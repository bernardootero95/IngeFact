import { useState, useEffect, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  getEmpresa,
  listReferenceTable,
  crearEmpresa,
  actualizarEmpresa,
  cambiarPlanEmpresa,
  listApiKeys,
  crearApiKey,
  revocarApiKey,
} from "@ingefact/core-api";
import { isValidEmail, calculateNitDV } from "@ingefact/utils";
import { ToastAlert, Button, FormSkeleton, ConfirmPopover, FieldError, fieldA11y } from "@ingefact/ui";
import CambioPlanSelector from "../components/CambioPlanSelector";
import VentasPlanPanel from "../components/VentasPlanPanel";
import { AMPLIACION, IGUAL, camposAlElegir, errorAmpliacion, esEditable, planPayload } from "../cambioPlan";
import { mensajeFacturaPlan } from "../facturaPlan";
import Sidebar from "../../../components/Sidebar";
import Footer from "../../../components/Footer";
import { calcularPrecio } from "../../pricing/pricingCalculator";

// Correo que el sync con Alegra pone a las empresas sin correo allá: no es de
// nadie, así que no sirve como usuario de acceso.
const CORREO_SIN_ASIGNAR = "sin_correo@empresa.com";

const emptyForm = {
  razonSocial: "",
  nombreComercial: "",
  numeroIdentificacion: "",
  digitoVerificacion: "",
  direccion: "",
  departamento: "",
  municipio: "",
  regimen: "",
  regimenFiscal: "",
  telefono: "",
  correoElectronico: "",
  nombreUsuario: "",
  notificacionCorreo: true,
  tipoOrganizacion: "",
  estadoEmpresa: "activo",
  maxDocumentos: "",
  precioPaquete: "",
  fechaInicio: "",
  fechaFin: "",
};

const CAMPOS_TAB_EMPRESA = [
  "razonSocial",
  "numeroIdentificacion",
  "digitoVerificacion",
  "departamento",
  "municipio",
  "regimen",
  "tipoOrganizacion",
];
const CAMPOS_TAB_SUSCRIPCION = [
  "correoElectronico",
  "nombreUsuario",
  "maxDocumentos",
  "precioPaquete",
  "fechaInicio",
  "fechaFin",
];

export default function CompanyFormPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const isEditing = Boolean(id);

  const [activeTab, setActiveTab] = useState("empresa");
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  // Correo con el que cargó la empresa: para avisar, al editarlo, que
  // también cambia el acceso del usuario.
  const [correoOriginal, setCorreoOriginal] = useState("");
  // Las empresas traídas del sync con Alegra llegan sin usuario de acceso:
  // al guardar se les crea y se les envía la clave temporal.
  const [tieneUsuario, setTieneUsuario] = useState(true);
  const creaUsuario = !isEditing || !tieneUsuario;
  // Paquete guardado (null si aún no tiene) y qué se va a hacer con él.
  const [planActual, setPlanActual] = useState(null);
  const [cambioPlan, setCambioPlan] = useState(null);

  const [catalogs, setCatalogs] = useState({
    departments: [],
    municipalities: [],
    regimes: [],
    orgTypes: [],
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const [apiKeys, setApiKeys] = useState([]);
  const [apiKeysLoading, setApiKeysLoading] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyNameError, setNewKeyNameError] = useState("");
  const [isGeneratingKey, setIsGeneratingKey] = useState(false);
  const [generatedKey, setGeneratedKey] = useState(null);
  const [toast, setToast] = useState({ message: null, type: "success" });

  const cargarDatos = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const byValue = (a, b) => a.value.localeCompare(b.value);
      const [depts, muns, regs, orgs, empresa] = await Promise.all([
        listReferenceTable("departamentos"),
        listReferenceTable("municipios"),
        listReferenceTable("responsabilidades_fiscales"),
        listReferenceTable("tipos_organizacion"),
        isEditing ? getEmpresa(id) : Promise.resolve(null),
      ]);

      setCatalogs({
        departments: [...depts].sort(byValue),
        municipalities: [...muns].sort(byValue),
        regimes: [...regs].sort(byValue),
        orgTypes: [...orgs].sort(byValue),
      });

      if (empresa) {
        setForm({
          razonSocial: empresa.razon_social || "",
          nombreComercial: empresa.nombre_comercial || "",
          numeroIdentificacion: empresa.numero_identificacion || "",
          digitoVerificacion: empresa.digito_verificacion || "",
          direccion: empresa.direccion || "",
          departamento: empresa.departamento || "",
          municipio: empresa.municipio || "",
          regimen: empresa.regimen || "",
          regimenFiscal: empresa.regimen_fiscal || "",
          telefono: empresa.telefono || "",
          correoElectronico: empresa.correo_electronico || "",
          notificacionCorreo: empresa.notificacion_correo ?? true,
          tipoOrganizacion: empresa.tipo_organizacion || "",
          estadoEmpresa: empresa.estado || "activo",
          maxDocumentos: empresa.suscripcion?.max_documentos || "",
          precioPaquete: "",
          fechaInicio: empresa.suscripcion?.fecha_inicio || "",
          fechaFin: empresa.suscripcion?.fecha_fin || "",
          nombreUsuario: empresa.usuario_nombre || "",
        });
        setCorreoOriginal(empresa.correo_electronico || "");
        setTieneUsuario(Boolean(empresa.usuario_nombre));
        if (empresa.suscripcion) {
          setPlanActual({
            maxDocumentos: empresa.suscripcion.max_documentos,
            fechaInicio: empresa.suscripcion.fecha_inicio,
            fechaFin: empresa.suscripcion.fecha_fin,
          });
          setCambioPlan(IGUAL);
        }
      }
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, [id, isEditing]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  const cargarApiKeys = useCallback(async () => {
    if (!isEditing) return;
    setApiKeysLoading(true);
    try {
      const data = await listApiKeys(id);
      setApiKeys(data || []);
    } catch (error) {
      setToast({ message: `Error al cargar las API keys: ${error.message}`, type: "error" });
    } finally {
      setApiKeysLoading(false);
    }
  }, [id, isEditing]);

  useEffect(() => {
    cargarApiKeys();
  }, [cargarApiKeys]);

  const handleGenerateKey = async (e) => {
    e.preventDefault();
    if (!newKeyName.trim()) {
      setNewKeyNameError("El nombre de la key es obligatorio.");
      return;
    }
    setIsGeneratingKey(true);
    try {
      const creada = await crearApiKey(id, newKeyName.trim());
      setGeneratedKey(creada.api_key);
      setNewKeyName("");
      setNewKeyNameError("");
      await cargarApiKeys();
    } catch (error) {
      setToast({ message: error.message, type: "error" });
    } finally {
      setIsGeneratingKey(false);
    }
  };

  const handleRevokeKey = async (apiKeyId) => {
    try {
      await revocarApiKey(id, apiKeyId);
      setToast({ message: "API key revocada.", type: "success" });
      await cargarApiKeys();
    } catch (error) {
      setToast({ message: error.message, type: "error" });
    }
  };

  const handleCopyKey = async () => {
    try {
      await navigator.clipboard.writeText(generatedKey);
      setToast({ message: "Key copiada al portapapeles.", type: "success" });
    } catch {
      setToast({ message: "No se pudo copiar automaticamente. Selecciona el texto manualmente.", type: "error" });
    }
  };

  const validateField = (field, value) => {
    let errorMsg = "";
    switch (field) {
      case "razonSocial":
        if (!value.trim()) errorMsg = "La razón social es obligatoria.";
        break;
      case "numeroIdentificacion":
        if (!value.trim()) errorMsg = "El NIT es obligatorio.";
        else if (!/^\d+$/.test(value)) errorMsg = "Debe contener solo números.";
        else if (!/^\d{5,15}$/.test(value)) errorMsg = "Debe tener entre 5 y 15 dígitos.";
        break;
      case "digitoVerificacion":
        if (!String(value).trim()) errorMsg = "Requerido.";
        else if (!/^\d$/.test(value)) errorMsg = "Un solo dígito.";
        break;
      case "correoElectronico":
        if (!value.trim()) errorMsg = "El correo es obligatorio.";
        else if (!isValidEmail(value)) errorMsg = "Correo inválido.";
        else if (creaUsuario && value.trim().toLowerCase() === CORREO_SIN_ASIGNAR)
          errorMsg = "Registra el correo real de la empresa: a él llegará la clave de acceso.";
        break;
      case "nombreUsuario":
        if (!value.trim()) errorMsg = "El nombre del usuario es obligatorio.";
        break;
      case "departamento":
        if (!value) errorMsg = "Seleccione un departamento.";
        break;
      case "municipio":
        if (!value) errorMsg = "Seleccione un municipio.";
        break;
      case "regimen":
        if (!value) errorMsg = "Seleccione una responsabilidad fiscal.";
        break;
      case "tipoOrganizacion":
        if (!value) errorMsg = "Seleccione el tipo de organización.";
        break;
      case "maxDocumentos":
        if (!value) errorMsg = "Obligatorio.";
        else if (isNaN(value) || Number(value) <= 0) errorMsg = "Debe ser mayor a 0.";
        break;
      case "precioPaquete":
        if (value !== "" && (isNaN(value) || Number(value) < 0)) errorMsg = "Debe ser un valor positivo.";
        break;
      case "fechaInicio":
        if (!value) errorMsg = "Obligatoria.";
        break;
      case "fechaFin":
        if (!value) errorMsg = "Obligatoria.";
        else if (form.fechaInicio && new Date(value) <= new Date(form.fechaInicio)) {
          errorMsg = "Debe ser posterior al inicio.";
        }
        break;
      default:
        break;
    }
    if (!errorMsg && cambioPlan === AMPLIACION) errorMsg = errorAmpliacion(field, value, planActual);
    setErrors((prev) => ({ ...prev, [field]: errorMsg }));
    return errorMsg;
  };

  const handleChange = (field) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    if (e.target.type !== "checkbox") validateField(field, value);
  };

  const handleCambioPlan = (cambio) => {
    setCambioPlan(cambio);
    setForm((prev) => ({ ...prev, ...camposAlElegir(cambio, planActual) }));
    setErrors((prev) => ({ ...prev, maxDocumentos: "", precioPaquete: "", fechaInicio: "", fechaFin: "" }));
  };

  const handleNitChange = (e) => {
    const val = e.target.value.replace(/\D/g, "");
    const calculatedDV = val ? calculateNitDV(val) : "";
    setForm((prev) => ({ ...prev, numeroIdentificacion: val, digitoVerificacion: calculatedDV }));
    validateField("numeroIdentificacion", val);
    if (val) validateField("digitoVerificacion", calculatedDV);
  };

  const handleDepartmentChange = (e) => {
    const val = e.target.value;
    setForm((prev) => ({ ...prev, departamento: val, municipio: "" }));
    validateField("departamento", val);
    validateField("municipio", "");
  };

  /** Valida todo y devuelve la primera pestaña con errores (null si no hay). */
  const checkAllErrors = () => {
    const conError = (fields) => fields.map((field) => validateField(field, form[field])).some(Boolean);
    const empresa = conError(CAMPOS_TAB_EMPRESA);
    const suscripcion = conError(CAMPOS_TAB_SUSCRIPCION);
    if (empresa) return "empresa";
    return suscripcion ? "suscripcion" : null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const tabConError = checkAllErrors();
    if (tabConError) {
      setActiveTab(tabConError);
      setSaveError(
        `Corrige los campos marcados en «${tabConError === "empresa" ? "Datos de la Empresa" : "Suscripción y Accesos"}» antes de guardar.`,
      );
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    try {
      let empresaId;
      if (isEditing) {
        await actualizarEmpresa(id, {
          razon_social: form.razonSocial,
          nombre_comercial: form.nombreComercial || null,
          direccion: form.direccion || null,
          departamento: form.departamento || null,
          municipio: form.municipio || null,
          regimen: form.regimen || null,
          regimen_fiscal: form.regimenFiscal || null,
          tipo_organizacion: form.tipoOrganizacion || null,
          telefono: form.telefono || null,
          correo_electronico: form.correoElectronico.trim(),
          notificacion_correo: form.notificacionCorreo,
          estado: form.estadoEmpresa,
          nombre_usuario: form.nombreUsuario.trim(),
        });
        empresaId = id;
      } else {
        const creada = await crearEmpresa({
          razon_social: form.razonSocial,
          nombre_comercial: form.nombreComercial || null,
          numero_identificacion: form.numeroIdentificacion,
          digito_verificacion: form.digitoVerificacion,
          direccion: form.direccion || null,
          departamento: form.departamento || null,
          municipio: form.municipio || null,
          regimen: form.regimen,
          regimen_fiscal: form.regimenFiscal || null,
          tipo_organizacion: form.tipoOrganizacion || null,
          telefono: form.telefono || null,
          correo_electronico: form.correoElectronico,
          notificacion_correo: form.notificacionCorreo,
          nombre_usuario: form.nombreUsuario,
        });
        empresaId = creada.id;
      }

      const cuerpoPlan = planPayload(cambioPlan, form);
      const plan = cuerpoPlan && (await cambiarPlanEmpresa(empresaId, cuerpoPlan));
      const correoAcceso = form.correoElectronico.trim();
      const base = !isEditing
        ? `Empresa creada. Se enviaron las credenciales de acceso a ${correoAcceso}.`
        : creaUsuario
          ? `Cambios guardados. Se creó el usuario y se enviaron las credenciales de acceso a ${correoAcceso}.`
          : "Cambios guardados.";
      const { message, type } = mensajeFacturaPlan(plan?.factura, base);
      navigate("/admin/companies", { state: { successMessage: message, toastType: type } });
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const filteredMunicipalities = catalogs.municipalities.filter((m) => m.department_code === form.departamento);

  const empresaTabHasErrors = Boolean(
    errors.razonSocial ||
      errors.numeroIdentificacion ||
      errors.departamento ||
      errors.municipio ||
      errors.regimen ||
      errors.tipoOrganizacion,
  );
  const suscripcionTabHasErrors = Boolean(
    errors.maxDocumentos ||
      errors.precioPaquete ||
      errors.fechaInicio ||
      errors.fechaFin ||
      errors.correoElectronico ||
      errors.nombreUsuario,
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-neutralCustom-50 font-sans">
      <Sidebar />

      <main className="relative flex-1 min-w-0 flex flex-col md:h-screen md:overflow-hidden">
        <header className="min-h-16 py-2 md:py-0 md:h-16 bg-white border-b border-neutralCustom-100 flex items-center justify-between gap-3 px-4 md:px-8 shrink-0">
          <div>
            <h2 className="text-lg font-medium text-neutralCustom-800">
              {isEditing ? "Gestionar empresa" : "Nueva empresa"}
            </h2>
            <p className="hidden sm:block text-xs text-neutralCustom-500">
              {isEditing ? "Actualiza los datos y el plan de documentos de la empresa." : "Registra la empresa, su usuario de acceso y su plan de documentos."}
            </p>
          </div>
          <Button
            onClick={() => navigate("/admin/companies")}
            variant="ghost"
          >
            Cancelar
          </Button>
        </header>

        <div className="p-4 md:p-8 flex-1 overflow-y-auto">
          <div className="max-w-3xl">
            {loading ? (
              <FormSkeleton label="Cargando..." />
            ) : loadError ? (
              <div role="alert" className="p-3 bg-red-50 border border-fiscal-danger text-fiscal-danger text-sm rounded-brand-md">
                {loadError}
              </div>
            ) : (
              <div className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm flex flex-col">
                <div className="flex border-b border-neutralCustom-100 px-6 shrink-0 bg-neutralCustom-50 rounded-t-brand-lg">
                  <button
                    type="button"
                    onClick={() => setActiveTab("empresa")}
                    className={`py-3 px-4 text-sm font-medium border-b-2 transition-colors ${
                      activeTab === "empresa"
                        ? "border-brand-600 text-brand-600"
                        : "border-transparent text-neutralCustom-500 hover:text-neutralCustom-700"
                    }`}
                  >
                    1. Datos de la Empresa
                    {empresaTabHasErrors && <span className="ml-2 inline-block w-2 h-2 rounded-full bg-fiscal-danger" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("suscripcion")}
                    className={`py-3 px-4 text-sm font-medium border-b-2 transition-colors flex items-center ${
                      activeTab === "suscripcion"
                        ? "border-brand-600 text-brand-600"
                        : "border-transparent text-neutralCustom-500 hover:text-neutralCustom-700"
                    }`}
                  >
                    2. Suscripción y Accesos
                    {suscripcionTabHasErrors && <span className="ml-2 w-2 h-2 rounded-full bg-fiscal-danger" />}
                  </button>
                  {isEditing && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("apiKeys")}
                      className={`py-3 px-4 text-sm font-medium border-b-2 transition-colors ${
                        activeTab === "apiKeys"
                          ? "border-brand-600 text-brand-600"
                          : "border-transparent text-neutralCustom-500 hover:text-neutralCustom-700"
                      }`}
                    >
                      3. API Keys
                    </button>
                  )}
                </div>

                <div className="p-6">
                  {saveError && (
                    <div role="alert" className="mb-6 p-3 bg-red-50 border border-fiscal-danger text-fiscal-danger text-sm rounded-brand-md">
                      {saveError}
                    </div>
                  )}

                  <form id="company-form" onSubmit={handleSubmit} className="space-y-6">
                    <div className={activeTab === "empresa" ? "block" : "hidden"}>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div className="col-span-1 md:col-span-2">
                          <label htmlFor="cf-razon-social" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Razón Social *
                          </label>
                          <input
                            id="cf-razon-social"
                            type="text"
                            value={form.razonSocial}
                            onChange={handleChange("razonSocial")}
                            className={`field w-full ${errors.razonSocial ? "border-fiscal-danger field-invalid" : ""}`}
                            {...fieldA11y("cf-razon-social", errors.razonSocial)}
                          />
                          {errors.razonSocial && <FieldError fieldId={"cf-razon-social"}>{errors.razonSocial}</FieldError>}
                        </div>

                        <div>
                          <label htmlFor="cf-nombre-comercial" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Nombre Comercial
                          </label>
                          <input
                            id="cf-nombre-comercial"
                            type="text"
                            value={form.nombreComercial}
                            onChange={handleChange("nombreComercial")}
                            className="field w-full"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="col-span-2">
                            <label htmlFor="cf-nit" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                              NIT *
                            </label>
                            <input
                              id="cf-nit"
                              type="text"
                              disabled={isEditing}
                              value={form.numeroIdentificacion}
                              onChange={handleNitChange}
                              className={`field w-full disabled:opacity-60 disabled:cursor-not-allowed ${errors.numeroIdentificacion ? "border-fiscal-danger field-invalid" : ""}`}
                              {...fieldA11y("cf-nit", errors.numeroIdentificacion)}
                            />
                            {errors.numeroIdentificacion && (
                              <FieldError fieldId={"cf-nit"}>{errors.numeroIdentificacion}</FieldError>
                            )}
                          </div>
                          <div className="col-span-1">
                            <label htmlFor="cf-dv" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                              DV *
                            </label>
                            <input
                              id="cf-dv"
                              type="text"
                              readOnly
                              value={form.digitoVerificacion}
                              className={`field w-full bg-neutralCustom-100 text-center font-bold text-neutralCustom-600 cursor-not-allowed ${errors.digitoVerificacion ? "border-fiscal-danger field-invalid" : ""}`}
                            />
                          </div>
                        </div>

                        <div className="col-span-1 md:col-span-2 border-t border-neutralCustom-100 pt-4 mt-2">
                          <h4 className="text-sm font-bold text-neutralCustom-800 mb-4">Contacto y Ubicación</h4>
                        </div>

                        <div className="col-span-1 md:col-span-2">
                          <label htmlFor="cf-direccion" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Dirección Física
                          </label>
                          <input
                            id="cf-direccion"
                            type="text"
                            value={form.direccion}
                            onChange={handleChange("direccion")}
                            className="field w-full"
                          />
                        </div>

                        <div>
                          <label htmlFor="cf-departamento" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Departamento (DIAN) *
                          </label>
                          <select
                            id="cf-departamento"
                            value={form.departamento}
                            onChange={handleDepartmentChange}
                            className={`field w-full ${errors.departamento ? "border-fiscal-danger field-invalid" : ""}`}
                            {...fieldA11y("cf-departamento", errors.departamento)}
                          >
                            <option value="">Seleccione un departamento...</option>
                            {catalogs.departments.map((d) => (
                              <option key={d.id} value={d.code}>
                                {d.code} - {d.value}
                              </option>
                            ))}
                          </select>
                          {errors.departamento && <FieldError fieldId={"cf-departamento"}>{errors.departamento}</FieldError>}
                        </div>

                        <div>
                          <label htmlFor="cf-municipio" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Municipio (DIAN) *
                          </label>
                          <select
                            id="cf-municipio"
                            value={form.municipio}
                            onChange={handleChange("municipio")}
                            disabled={!form.departamento}
                            className={`field w-full disabled:opacity-50 disabled:cursor-not-allowed ${errors.municipio ? "border-fiscal-danger field-invalid" : ""}`}
                            {...fieldA11y("cf-municipio", errors.municipio)}
                          >
                            <option value="">Seleccione un municipio...</option>
                            {filteredMunicipalities.map((m) => (
                              <option key={m.id} value={m.code}>
                                {m.code} - {m.value}
                              </option>
                            ))}
                          </select>
                          {errors.municipio && <FieldError fieldId={"cf-municipio"}>{errors.municipio}</FieldError>}
                        </div>

                        <div>
                          <label htmlFor="cf-regimen" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Responsabilidad Fiscal *
                          </label>
                          <select
                            id="cf-regimen"
                            value={form.regimen}
                            onChange={handleChange("regimen")}
                            className={`field w-full ${errors.regimen ? "border-fiscal-danger field-invalid" : ""}`}
                            {...fieldA11y("cf-regimen", errors.regimen)}
                          >
                            <option value="">Seleccione...</option>
                            {catalogs.regimes.map((r) => (
                              <option key={r.id} value={r.code}>
                                {r.code} - {r.value}
                              </option>
                            ))}
                          </select>
                          {errors.regimen && <FieldError fieldId={"cf-regimen"}>{errors.regimen}</FieldError>}
                        </div>

                        <div>
                          <label htmlFor="cf-tipo-org" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Tipo de Organización *
                          </label>
                          <select
                            id="cf-tipo-org"
                            value={form.tipoOrganizacion}
                            onChange={handleChange("tipoOrganizacion")}
                            className={`field w-full ${errors.tipoOrganizacion ? "border-fiscal-danger field-invalid" : ""}`}
                            {...fieldA11y("cf-tipo-org", errors.tipoOrganizacion)}
                          >
                            <option value="">Seleccione...</option>
                            {catalogs.orgTypes.map((o) => (
                              <option key={o.id} value={o.code}>
                                {o.code} - {o.value}
                              </option>
                            ))}
                          </select>
                          {errors.tipoOrganizacion && (
                            <FieldError fieldId={"cf-tipo-org"}>{errors.tipoOrganizacion}</FieldError>
                          )}
                        </div>

                        <div>
                          <label htmlFor="cf-regimen-fiscal" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Régimen Fiscal
                          </label>
                          <select
                            id="cf-regimen-fiscal"
                            value={form.regimenFiscal}
                            onChange={handleChange("regimenFiscal")}
                            className="field w-full"
                          >
                            <option value="">Seleccione...</option>
                            <option value="48">48 - Responsable de IVA</option>
                            <option value="49">49 - No responsable de IVA</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="cf-telefono" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Teléfono / Celular
                          </label>
                          <input
                            id="cf-telefono"
                            type="text"
                            value={form.telefono}
                            onChange={handleChange("telefono")}
                            className="field w-full"
                          />
                        </div>
                      </div>
                    </div>

                    <div className={activeTab === "suscripcion" ? "block" : "hidden"}>
                      <div className="bg-brand-50/30 border border-brand-100 rounded-brand-md p-4 mb-6">
                        <h4 className="text-sm font-bold text-brand-800 mb-2">Usuario administrador de la empresa</h4>
                        <p className="text-xs text-brand-600 mb-4">
                          El correo electrónico funcionará como usuario de acceso principal para esta empresa.
                        </p>
                        {isEditing && !tieneUsuario && (
                          <div
                            className="mb-4 rounded-brand-md border border-fiscal-warning/40 bg-fiscal-warning/10 p-3 text-xs text-neutralCustom-800"
                            role="status"
                          >
                            Esta empresa todavía no tiene usuario de acceso (se trajo desde Alegra). Registra su correo
                            real y el nombre del administrador: al guardar se creará el usuario y se le enviará una
                            clave temporal.
                          </div>
                        )}

                        <div>
                          <label htmlFor="cf-correo" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Correo Electrónico *
                          </label>
                          <input
                            id="cf-correo"
                            type="email"
                            value={form.correoElectronico}
                            onChange={handleChange("correoElectronico")}
                            className={`field w-full ${errors.correoElectronico ? "border-fiscal-danger field-invalid" : "border-brand-200"}`}
                            {...fieldA11y("cf-correo", errors.correoElectronico)}
                          />
                          {errors.correoElectronico && (
                            <FieldError fieldId={"cf-correo"}>{errors.correoElectronico}</FieldError>
                          )}
                          {isEditing &&
                            tieneUsuario &&
                            !errors.correoElectronico &&
                            form.correoElectronico.trim().toLowerCase() !== correoOriginal.toLowerCase() && (
                              <p className="mt-1 text-xs text-brand-700" role="status">
                                Al guardar, el usuario iniciará sesión con este correo (su contraseña no cambia) y
                                también se actualizará en Alegra. Se avisará al correo anterior y al nuevo.
                              </p>
                            )}
                        </div>

                        <div className="mt-3">
                          <label htmlFor="cf-nombre-usuario" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Nombre del Usuario Administrador *
                          </label>
                          <input
                            id="cf-nombre-usuario"
                            type="text"
                            value={form.nombreUsuario}
                            onChange={handleChange("nombreUsuario")}
                            className={`field w-full ${errors.nombreUsuario ? "border-fiscal-danger field-invalid" : "border-brand-200"}`}
                            {...fieldA11y("cf-nombre-usuario", errors.nombreUsuario)}
                          />
                          {errors.nombreUsuario && (
                            <FieldError fieldId={"cf-nombre-usuario"}>{errors.nombreUsuario}</FieldError>
                          )}
                          {creaUsuario && (
                            <p className="mt-1 text-xs text-brand-600">
                              Se le enviará una clave temporal a este correo para su primer inicio de sesión.
                            </p>
                          )}
                        </div>

                        <div className="mt-3 flex items-center">
                          <input
                            type="checkbox"
                            id="cf-notificacion-correo"
                            checked={form.notificacionCorreo}
                            onChange={handleChange("notificacionCorreo")}
                            className="h-4 w-4 text-brand-600 focus:ring-brand-500 border-gray-300 rounded"
                          />
                          <label htmlFor="cf-notificacion-correo" className="ml-2 block text-sm text-neutralCustom-700">
                            Enviar notificaciones del sistema a este correo
                          </label>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div className="col-span-1 md:col-span-2 border-b border-neutralCustom-100 pb-2">
                          <h4 className="text-sm font-bold text-neutralCustom-800">Plan de documentos</h4>
                          <p className="text-xs text-neutralCustom-500 mt-0.5">
                            Al vender un paquete se emite automáticamente su factura electrónica de contado al correo de
                            la empresa.
                          </p>
                        </div>

                        {planActual && (
                          <CambioPlanSelector valor={cambioPlan} onChange={handleCambioPlan} disabled={isSaving} />
                        )}

                        <div>
                          <label htmlFor="cf-max-docs" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Máx. Documentos a Emitir *
                          </label>
                          <input
                            id="cf-max-docs"
                            disabled={!esEditable(cambioPlan, "maxDocumentos")}
                            type="number"
                            min="1"
                            value={form.maxDocumentos}
                            onChange={handleChange("maxDocumentos")}
                            className={`field w-full ${errors.maxDocumentos ? "border-fiscal-danger field-invalid" : ""}`}
                            placeholder="Ej: 1200"
                            {...fieldA11y("cf-max-docs", errors.maxDocumentos)}
                          />
                          {errors.maxDocumentos && <FieldError fieldId={"cf-max-docs"}>{errors.maxDocumentos}</FieldError>}
                        </div>

                        <div>
                          <label htmlFor="cf-precio" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Precio del paquete (COP)
                          </label>
                          <input
                            id="cf-precio"
                            disabled={!esEditable(cambioPlan, "precioPaquete")}
                            type="number"
                            min="0"
                            value={form.precioPaquete}
                            onChange={handleChange("precioPaquete")}
                            className={`field w-full ${errors.precioPaquete ? "border-fiscal-danger field-invalid" : ""}`}
                            placeholder={
                              cambioPlan === AMPLIACION
                                ? "Ej: 90000"
                                : Number(form.maxDocumentos) > 0
                                ? `Sugerido: ${calcularPrecio(Number(form.maxDocumentos)).precio}`
                                : "Se sugiere según la calculadora"
                            }
                            {...fieldA11y("cf-precio", errors.precioPaquete)}
                          />
                          <p className="text-xs text-neutralCustom-500 mt-1">
                            {cambioPlan === AMPLIACION
                              ? "Lo que se cobra por la ampliación."
                              : "Solo aplica si es una venta. Vacío usa el sugerido."}
                          </p>
                          {errors.precioPaquete && <FieldError fieldId={"cf-precio"}>{errors.precioPaquete}</FieldError>}
                        </div>

                        <div>
                          <label htmlFor="cf-fecha-inicio" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Fecha de Inicio *
                          </label>
                          <input
                            id="cf-fecha-inicio"
                            disabled={!esEditable(cambioPlan, "fechaInicio")}
                            type="date"
                            value={form.fechaInicio}
                            onChange={handleChange("fechaInicio")}
                            className={`field w-full ${errors.fechaInicio ? "border-fiscal-danger field-invalid" : ""}`}
                            {...fieldA11y("cf-fecha-inicio", errors.fechaInicio)}
                          />
                          {errors.fechaInicio && <FieldError fieldId={"cf-fecha-inicio"}>{errors.fechaInicio}</FieldError>}
                        </div>

                        <div>
                          <label htmlFor="cf-fecha-fin" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Fecha de Finalización *
                          </label>
                          <input
                            id="cf-fecha-fin"
                            disabled={!esEditable(cambioPlan, "fechaFin")}
                            type="date"
                            value={form.fechaFin}
                            onChange={handleChange("fechaFin")}
                            className={`field w-full ${errors.fechaFin ? "border-fiscal-danger field-invalid" : ""}`}
                            {...fieldA11y("cf-fecha-fin", errors.fechaFin)}
                          />
                          {errors.fechaFin && <FieldError fieldId={"cf-fecha-fin"}>{errors.fechaFin}</FieldError>}
                        </div>

                        <div>
                          <label htmlFor="cf-estado" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Estado de la Empresa
                          </label>
                          <select
                            id="cf-estado"
                            value={form.estadoEmpresa}
                            onChange={handleChange("estadoEmpresa")}
                            className="field w-full"
                          >
                            <option value="activo">Activo</option>
                            <option value="inactivo">Inactivo / Suspendido</option>
                          </select>
                        </div>
                      </div>

                      {isEditing && <VentasPlanPanel empresaId={id} onMensaje={setToast} />}
                    </div>
                  </form>

                  {isEditing && activeTab === "apiKeys" && (
                    <div>
                      <div className="bg-brand-50/30 border border-brand-100 rounded-brand-md p-4 mb-6">
                        <h4 className="text-sm font-bold text-brand-800 mb-1">Integraciones externas</h4>
                        <p className="text-xs text-brand-600">
                          Las API keys permiten que un sistema externo hable con IngeFact (Facturas, Clientes y
                          Productos) sin un usuario de la web. Cada key solo se muestra en claro una vez, al
                          generarla.
                        </p>
                      </div>

                      {generatedKey && (
                        <div className="mb-6 p-4 bg-amber-50 border border-amber-300 rounded-brand-md">
                          <p className="text-sm font-bold text-amber-800 mb-2">
                            Copia esta key ahora — no se volverá a mostrar.
                          </p>
                          <div className="flex items-center gap-2">
                            <code className="flex-1 px-3 py-2 bg-white border border-amber-200 rounded-brand-md text-xs break-all">
                              {generatedKey}
                            </code>
                            <Button variant="primary" className="shrink-0" onClick={handleCopyKey}>
                              Copiar
                            </Button>
                          </div>
                          <Button variant="link" className="mt-2 text-xs" onClick={() => setGeneratedKey(null)}>
                            Ya la copié, ocultar
                          </Button>
                        </div>
                      )}

                      <form onSubmit={handleGenerateKey} className="flex items-end gap-3 mb-6">
                        <div className="flex-1">
                          <label htmlFor="cf-nueva-key" className="block text-sm font-medium text-neutralCustom-700 mb-1">
                            Nombre de la nueva key
                          </label>
                          <input
                            id="cf-nueva-key"
                            type="text"
                            value={newKeyName}
                            onChange={(e) => {
                              setNewKeyName(e.target.value);
                              if (e.target.value.trim()) setNewKeyNameError("");
                            }}
                            placeholder="Ej: Integracion Sistema de Pedidos"
                            className={`field w-full ${newKeyNameError ? "border-fiscal-danger field-invalid" : ""}`}
                            {...fieldA11y("cf-nueva-key", newKeyNameError)}
                          />
                          {newKeyNameError && <FieldError fieldId={"cf-nueva-key"}>{newKeyNameError}</FieldError>}
                        </div>
                        <Button
                          type="submit"
                          variant="primary"
                          loading={isGeneratingKey}
                          className="shrink-0"
                        >
                          Generar key
                        </Button>
                      </form>

                      {apiKeysLoading ? (
                        <p className="text-sm text-neutralCustom-500">Cargando keys...</p>
                      ) : apiKeys.length === 0 ? (
                        <p className="text-sm text-neutralCustom-500">Esta empresa todavía no tiene ninguna API key.</p>
                      ) : (
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-left text-xs text-neutralCustom-500 border-b border-neutralCustom-100">
                              <th scope="col" className="py-2 font-medium">Nombre</th>
                              <th scope="col" className="py-2 font-medium">Prefijo</th>
                              <th scope="col" className="py-2 font-medium">Creada</th>
                              <th scope="col" className="py-2 font-medium">Último uso</th>
                              <th scope="col" className="py-2 font-medium">Estado</th>
                              <th scope="col" className="py-2 font-medium"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {apiKeys.map((k) => (
                              <tr key={k.id} className="border-b border-neutralCustom-50">
                                <td className="py-2">{k.nombre}</td>
                                <td className="py-2 font-mono text-xs text-neutralCustom-500">{k.prefijo}…</td>
                                <td className="py-2 text-neutralCustom-500">
                                  {new Date(k.creado).toLocaleDateString()}
                                </td>
                                <td className="py-2 text-neutralCustom-500">
                                  {k.ultimo_uso ? new Date(k.ultimo_uso).toLocaleString() : "Nunca"}
                                </td>
                                <td className="py-2">
                                  {k.revocada ? (
                                    <span className="px-2 py-0.5 bg-neutralCustom-100 text-neutralCustom-500 text-xs rounded-full">
                                      Revocada
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 bg-green-100 text-green-700 text-xs rounded-full">
                                      Activa
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 text-right">
                                  {!k.revocada && (
                                    <ConfirmPopover
                                      message={`¿Revocar la key "${k.nombre}"? Esta acción no se puede deshacer.`}
                                      confirmLabel="Revocar"
                                      onConfirm={() => handleRevokeKey(k.id)}
                                    >
                                      {({ ask }) => (
                                        <Button
                                          onClick={ask}
                                          variant="link-danger"
                                          className="text-xs"
                                        >
                                          Revocar
                                        </Button>
                                      )}
                                    </ConfirmPopover>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}
                </div>

                <div className="p-6 border-t border-neutralCustom-100 flex justify-end gap-3 shrink-0">
                  <Button variant="ghost" onClick={() => navigate("/admin/companies")}>
                    Cancelar
                  </Button>

                  {activeTab === "empresa" ? (
                    <Button variant="primary" onClick={() => setActiveTab("suscripcion")}>
                      Siguiente
                    </Button>
                  ) : activeTab === "suscripcion" ? (
                    <Button
                      form="company-form"
                      type="submit"
                      variant="primary"
                      loading={isSaving}
                    >
                      {isEditing ? "Guardar" : "Crear empresa"}
                    </Button>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
        <Footer />
      </main>

      <ToastAlert
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: null, type: "success" })}
      />
    </div>
  );
}
