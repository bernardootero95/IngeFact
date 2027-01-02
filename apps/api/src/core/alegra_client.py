import time

import httpx

from src.core.config import get_settings

# Descarga del XML firmado (URL S3 de `files.xml`): 3 intentos de hasta 15 s
# con esperas de 1 y 2 s entre ellos -- peor caso ~48 s, igual de acotado que
# las dos descargas de 30 s que se hacian antes para un mismo correo.
TIMEOUT_DESCARGA_XML = 15
ESPERAS_DESCARGA_XML: tuple[float, ...] = (1.0, 2.0)


class AlegraApiError(Exception):
    """Error definitivo de Alegra (4xx) -- no tiene sentido reintentar."""

    def __init__(self, status_code: int, body: dict):
        self.status_code = status_code
        self.body = body
        super().__init__(f"Alegra respondio {status_code}: {body}")


class AlegraTransientError(Exception):
    """Error transitorio (timeout, corte de red, 5xx) -- candidato a reintento con backoff."""


class AlegraClient:
    """
    Cliente delgado para la API e-provider de Alegra.

    Hallazgos de Sprint 0 (ver docs/alegra-investigacion.md) ya incorporados aqui:
    - POST /companies responde anidado bajo "company", no plano.
    - POST /test-sets responde anidado bajo "testSet" (singular), no "testSets".
    """

    SANDBOX_GOVERNMENT_ID = "a70562e0-631e-4ceb-aa65-36887b57dc17"

    def __init__(self):
        settings = get_settings()
        self._base_url = settings.alegra_base_url
        self._headers = {
            "Authorization": f"Bearer {settings.alegra_token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    def _request(self, method: str, path: str, *, headers: dict | None = None, **kwargs) -> dict:
        try:
            resp = httpx.request(
                method, f"{self._base_url}{path}", headers=self._headers | (headers or {}), timeout=30, **kwargs
            )
        except httpx.TransportError as exc:
            # Timeout, conexion cortada o rechazada: sin esto un corte de red
            # salia como 500 y tumbaba el resto de la tanda en un envio masivo.
            raise AlegraTransientError(str(exc)) from exc

        if resp.status_code >= 500:
            raise AlegraTransientError(f"Alegra respondio {resp.status_code}")

        try:
            body = resp.json()
        except ValueError:
            body = {}

        if resp.status_code >= 400:
            raise AlegraApiError(resp.status_code, body)

        return body

    def create_company(self, payload: dict) -> dict:
        body = self._request("POST", "/companies", json=payload)
        return body["company"]

    def update_company(self, company_id: str, payload: dict) -> dict:
        """PATCH /companies/{id} -- actualiza solo los campos enviados (no hace
        falta mandar la empresa completa). Usado para desactivar
        notificationByEmail en empresas ya provisionadas (ver
        scripts/deshabilitar_notificacion_alegra.py); confirmado contra
        https://e-provider-docs.alegra.com/reference/updatecompany."""
        body = self._request("PATCH", f"/companies/{company_id}", json=payload)
        return body["company"]

    def get_reference_catalog(self, path: str, key: str) -> list[dict]:
        """GET generico para los catalogos DIAN de Alegra (/dian/*). `key` es
        el nombre de la clave bajo la que responde el arreglo (ej. `{"departments": [...]}`)."""
        body = self._request("GET", path)
        return body.get(key) or []

    def list_companies(self, from_id: int = 0, limit: int = 80) -> dict:
        """Una pagina del listado de empresas en Alegra. El llamador pagina
        avanzando `from_id` mientras la respuesta venga llena (ver sync-companies)."""
        return self._request("GET", f"/companies?limit={limit}&from={from_id}")

    def get_resolution(self, nit: str) -> dict:
        """GET /resolutions/{nit}. Hallazgo de Sprint 0: este endpoint solo
        funciona en produccion, en sandbox siempre responde AEP9006."""
        return self._request("GET", f"/resolutions/{nit}")

    def get_acquirer_info(self, identification_type: str, identification_number: str) -> dict:
        """GET /acquirer-info -- consulta DIAN de nombre/correo de un
        adquiriente por tipo+numero de documento (usado para autocompletar el
        formulario de Clientes)."""
        return self._request(
            "GET",
            f"/acquirer-info?identificationType={identification_type}"
            f"&identificationNumber={identification_number}",
        )

    def create_invoice(self, payload: dict, clave: str | None = None) -> dict:
        """POST /invoices. La respuesta 201 ya trae invoice.legalStatus
        (ACCEPTED|REJECTED) inline (verificado en Sprint 0/8, ver
        docs/alegra-investigacion.md) -- no hace falta esperar al webhook
        para reflejar el resultado.

        `clave` (Idempotency-Key): repetir el envio con la misma devuelve el
        mismo documento en vez de crear otro."""
        extra = {"headers": {"Idempotency-Key": clave}} if clave else {}
        return self._request("POST", "/invoices", json=payload, **extra)

    def get_invoice(self, invoice_id: str) -> dict:
        """GET /invoices/{id} -- usado para re-pedir la URL S3 firmada del
        XML (expira en 1h, no se persiste). Sin PDF: confirmado en Sprint 8
        que Alegra no lo expone (ver docs/alegra-investigacion.md)."""
        return self._request("GET", f"/invoices/{invoice_id}")

    def create_credit_note(self, payload: dict) -> dict:
        """POST /credit-notes. Verificado en vivo contra el sandbox (Sprint
        9): a diferencia de /invoices, no exige un bloque "resolution"
        propio -- si exige "invoicePeriod" (no documentado oficialmente) y
        "associatedDocuments[]" referenciando la factura original. Debe
        salir de la misma empresa/NIT que emitio esa factura."""
        return self._request("POST", "/credit-notes", json=payload)

    def get_credit_note(self, credit_note_id: str) -> dict:
        """GET /credit-notes/{id} -- usado para re-pedir la URL S3 firmada
        del XML, mismo patron que get_invoice."""
        return self._request("GET", f"/credit-notes/{credit_note_id}")

    def create_debit_note(self, payload: dict) -> dict:
        """POST /debit-notes. Mismo patron que create_credit_note (payload
        identico salvo el endpoint), verificado en vivo contra el sandbox
        en Sprint 9. Nota: la respuesta real trae `debitNote.number` como
        string, a diferencia de `creditNote.number` (entero) -- no confiar
        en el tipo de ese campo si se llega a usar."""
        return self._request("POST", "/debit-notes", json=payload)

    def get_debit_note(self, debit_note_id: str) -> dict:
        """GET /debit-notes/{id} -- mismo patron que get_credit_note."""
        return self._request("GET", f"/debit-notes/{debit_note_id}")

    @staticmethod
    def fetch_raw(url: str) -> bytes:
        """GET plano a una URL fuera de la API de Alegra (ej. la URL S3
        firmada de `files.xml`) -- sin base_url ni headers de auth, la URL
        ya trae su propia firma en la query string.

        Reintenta ante fallas de red (timeout, conexion) o un 5xx: visto en
        produccion (Sentry INGEFACT-API-2, 2026-12-07) que una descarga del
        XML se quedaba colgada 30 s y el correo de la factura no salia. Un 4xx
        (p.ej. la URL firmada ya vencio) se propaga de inmediato."""
        for espera in ESPERAS_DESCARGA_XML:
            try:
                return AlegraClient._descargar(url)
            except httpx.TransportError:
                pass
            except httpx.HTTPStatusError as exc:
                if exc.response.status_code < 500:
                    raise
            time.sleep(espera)
        return AlegraClient._descargar(url)

    @staticmethod
    def _descargar(url: str) -> bytes:
        resp = httpx.get(url, timeout=TIMEOUT_DESCARGA_XML)
        resp.raise_for_status()
        return resp.content

    def register_receiver_event(self, payload: dict) -> dict:
        """POST /events/from-cufe. Verificado en vivo (Fase 4, ver
        docs/alegra-investigacion.md): solo exige el CUFE de la factura
        (`uuid`) + `type` (030-034) + `number` -- NO hace falta precargar
        datos financieros de la factura recibida, Alegra los resuelve del
        lado del CUFE. La DIAN valida de verdad que la empresa que llama sea
        la receptora real de esa factura (confirmado con un caso REJECTED a
        proposito)."""
        return self._request("POST", "/events/from-cufe", json=payload)

    def get_invoice_events(self, cufe: str) -> dict:
        """GET /events/invoice/{cufe} -- eventos que la DIAN tiene para una
        factura, sin importar desde donde se registraron. Verificado en
        sandbox: `statusCode` "00" + `events[]` ({responseCode, eventName,
        effectiveTime "YYYY-MM-DD HH:MM:SS" hora Colombia,
        documentReference.{number, uuid=CUDE}}); "67" = sin eventos."""
        return self._request("GET", f"/events/invoice/{cufe}")

    def get_document_by_track_id(self, track_id: str) -> dict:
        """GET /get-by-trackid -- consulta en la DIAN un documento por su
        CUFE/CUDE, sin importar quien lo emitio. Verificado en sandbox: trae
        `dianStatus` (AUTHORIZED, ...), un resumen en `document` y el XML UBL
        completo en `xmlDocument.content` (base64), de donde se leen
        proveedor, vencimiento y forma de pago. 404 = CUFE inexistente."""
        return self._request("GET", "/get-by-trackid", params={"trackId": track_id})

    def create_support_document(self, payload: dict) -> dict:
        """POST /support-documents. Verificado en vivo (Fase 3, ver
        docs/alegra-investigacion.md): endpoint propio, distinto de
        /invoices -- exige su propio bloque "resolution" (sin
        technicalKey), "company"/"supplier" completos (con
        company.taxCode/supplier.taxCode como objeto {"id": ...}, no el
        string plano de items[].taxes[].taxCode), y "items[].standardCode".
        La respuesta 201 ya trae supportDocument.legalStatus inline, igual
        que create_invoice -- el equivalente al CUFE se llama "cuds"."""
        return self._request("POST", "/support-documents", json=payload)

    def get_support_document(self, support_document_id: str) -> dict:
        """GET /support-documents/{id} -- usado para re-pedir la URL S3
        firmada del XML (expira en 1h, no se persiste), mismo patron que
        get_invoice. Verificado en vivo: trae files.xml y
        files.applicationResponse, sin PDF."""
        return self._request("GET", f"/support-documents/{support_document_id}")

    def create_payroll(self, payload: dict) -> dict:
        """POST /payrolls. Verificado en vivo (Fase 5, ver
        docs/alegra-investigacion.md): a diferencia de Factura/Documento
        Soporte, NO exige un bloque "resolution" -- solo el test-set de
        habilitacion type="payrolls". La respuesta 201 viene envuelta en
        "payroll" (la propiedad del schema OpenAPI se llama "emission",
        pero la clave real de la respuesta es "payroll") con legalStatus
        inline igual que create_invoice, mas "files.xml" con URL firmada y
        "qrCodeContent"/"signatureValue" ya resueltos (no hace falta
        extraerlos del XML)."""
        return self._request("POST", "/payrolls", json=payload)

    def get_payroll(self, payroll_id: str) -> dict:
        """GET /payrolls/{id} -- mismo shape que create_payroll, con
        "files.xml" firmado de nuevo (expira 1h, no se persiste)."""
        return self._request("GET", f"/payrolls/{payroll_id}")

    def cancel_payroll(self, payroll_id: str, prefix: str, number: int) -> dict:
        """POST /payrolls/{id}/cancel. Verificado en vivo: `number` debe
        viajar como JSON number (no string, pese a que el schema OpenAPI
        dice "type": "string") y es el numero de la anulacion MISMA, con su
        propia numeracion independiente del payroll que se anula -- no el
        numero del payroll original."""
        return self._request("POST", f"/payrolls/{payroll_id}/cancel", json={"prefix": prefix, "number": number})

    def get_company(self, company_id: str) -> dict:
        """GET /companies/{id}. Verificado en vivo: trae
        `governmentStatus` = {"invoices"|"payrolls": AUTHORIZED|UNAUTHORIZED|IN_PROCESS};
        si falta la clave de un tipo, la empresa nunca se habilito para ese tipo."""
        body = self._request("GET", f"/companies/{company_id}")
        return body["company"]

    def create_test_set(
        self, company_id: str, document_type: str = "invoices", government_id: str | None = None
    ) -> dict:
        """POST /test-sets. Verificado en vivo: un governmentId con formato
        valido pero desconocido NO da 4xx -- responde 201 con status FAILED y
        el motivo en `errors`. Si la empresa ya tenia el set aprobado
        responde 400 AEP4007 (con `approvedTestSet`)."""
        body = self._request(
            "POST",
            "/test-sets",
            json={
                "type": document_type,
                "governmentId": government_id or self.SANDBOX_GOVERNMENT_ID,
                "company": {"id": company_id},
            },
        )
        return body["testSet"]

    def get_test_set(self, test_set_id: str) -> dict:
        """GET /test-sets/{id} -- id interno de Alegra (no el governmentId)."""
        body = self._request("GET", f"/test-sets/{test_set_id}")
        return body["testSet"]
