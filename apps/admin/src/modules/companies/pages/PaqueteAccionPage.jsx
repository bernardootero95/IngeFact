import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import {
  cambiarPlanEmpresa,
  cambiarPlanPuntoVentaEmpresa,
  getEmpresa,
  listBolsasPuntoVenta,
  listPlanesPuntoVenta,
  venderBolsaEmpresa,
} from "@ingefact/core-api";
import { Button, FormAlert, FormSkeleton } from "@ingefact/ui";
import AdminLayout from "../../../components/AdminLayout";
import { formatoNumero } from "../../conciliacion/conciliacion";
import { MARGEN_MINIMO_PCT, MESES_PLAN, margenDocumentos, margenPuntoVenta } from "../../puntoVenta/margen";
import useComision from "../../puntoVenta/useComision";
import {
  ACCIONES,
  AMPLIACION,
  BOLSA,
  DOCUMENTOS,
  NOMBRE_PRODUCTO,
  PUNTO_VENTA,
  accionesDisponibles,
  erroresDe,
  esVenta,
  payloadCambio,
  precioFinal,
  precioSugerido,
  valoresIniciales,
} from "../cambioPlan";
import { formatoFecha } from "../companyRows";
import CamposPaquete from "../components/CamposPaquete";
import ResumenVenta from "../components/ResumenVenta";
import { mensajeFacturaPlan } from "../facturaPlan";

const HECHO = {
  nuevo: "Paquete vendido.",
  renovacion: "Paquete renovado.",
  ampliacion: "Paquete ampliado.",
  correccion: "Paquete corregido.",
  bolsa: "Bolsa vendida.",
};

function enviar(empresaId, producto, accion, cuerpo) {
  if (accion === BOLSA) return venderBolsaEmpresa(empresaId, cuerpo);
  return producto === DOCUMENTOS
    ? cambiarPlanEmpresa(empresaId, cuerpo)
    : cambiarPlanPuntoVentaEmpresa(empresaId, cuerpo);
}

/** Lo que se va a guardar, con el margen de lo que se está vendiendo. */
function resumir({ producto, accion, valores, catalogo, precio, comision }) {
  if (accion === BOLSA) {
    const bolsa = catalogo.bolsas.find((b) => b.id === valores.bolsaId);
    return {
      filas: [
        ["Bolsa", bolsa.nombre],
        ["Documentos que suma", formatoNumero(bolsa.cantidad)],
      ],
      margen: margenPuntoVenta(precio, bolsa.cantidad, comision),
    };
  }
  const vigencia = ["Vigencia", `${formatoFecha(valores.fechaInicio)} – ${formatoFecha(valores.fechaFin)}`];
  // El valor de una ampliación es solo la diferencia: su margen no se puede
  // medir contra el paquete completo.
  const conMargen = precio !== null && accion !== AMPLIACION;
  if (producto === DOCUMENTOS) {
    const documentos = Number(valores.maxDocumentos);
    return {
      filas: [["Documentos", formatoNumero(documentos)], vigencia],
      margen: conMargen ? margenDocumentos(precio, documentos, comision) : null,
    };
  }
  const plan = catalogo.planes.find((p) => p.id === valores.planId);
  return {
    filas: [["Plan", plan.nombre], ["Documentos al mes", formatoNumero(plan.documentos_mes)], vigencia],
    margen: conMargen ? margenPuntoVenta(precio, plan.documentos_mes * MESES_PLAN, comision) : null,
  };
}

function Formulario({ empresa, producto, accion, catalogo, volver }) {
  const comision = useComision();
  const paquete = producto === DOCUMENTOS ? empresa.suscripcion : empresa.punto_venta;
  const [valores, setValores] = useState(() => valoresIniciales(producto, accion, paquete));
  const [errores, setErrores] = useState({});
  const [revisando, setRevisando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);

  const sugeridoCon = (v) => precioSugerido({ producto, accion, valores: v, paquete, ...catalogo });
  const sugerido = sugeridoCon(valores);
  const precio = esVenta(accion) ? precioFinal(valores, sugerido) : null;

  useEffect(() => {
    if (revisando) document.getElementById("resumen-titulo")?.focus();
  }, [revisando]);

  const cambiar = (campo, valor) => {
    const nuevos = { ...valores, [campo]: valor };
    setValores(nuevos);
    // Solo se marca lo que ya tocó, y lo que ese cambio arregla.
    const todos = erroresDe(producto, accion, nuevos, { paquete, sugerido: sugeridoCon(nuevos) });
    setErrores((prev) => ({
      ...Object.fromEntries(Object.keys(prev).map((c) => [c, todos[c]])),
      [campo]: todos[campo],
    }));
  };

  const revisar = (e) => {
    e.preventDefault();
    const encontrados = erroresDe(producto, accion, valores, { paquete, sugerido });
    setErrores(encontrados);
    const [primero] = Object.keys(encontrados);
    if (primero) document.getElementById(primero)?.focus();
    else setRevisando(true);
  };

  const confirmar = async () => {
    setGuardando(true);
    setError(null);
    try {
      const respuesta = await enviar(empresa.id, producto, accion, payloadCambio(producto, accion, valores, sugerido));
      volver(mensajeFacturaPlan(respuesta.factura, HECHO[accion]));
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <div className="mb-6">
        <h3 className="text-base font-semibold text-neutralCustom-800">{empresa.razon_social}</h3>
        <p className="mt-0.5 text-sm text-neutralCustom-600">{ACCIONES[accion].ayuda}</p>
      </div>
      <FormAlert className="mb-5">{error}</FormAlert>
      {revisando ? (
        <>
          <ResumenVenta
            {...resumir({ producto, accion, valores, catalogo, precio, comision })}
            precio={precio}
            minimo={producto === PUNTO_VENTA ? MARGEN_MINIMO_PCT : 0}
            razonSocial={empresa.razon_social}
          />
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <Button variant="ghost" onClick={() => setRevisando(false)} disabled={guardando}>
              Volver a editar
            </Button>
            <Button variant="primary" onClick={confirmar} loading={guardando}>
              {precio > 0 ? "Confirmar y facturar" : "Confirmar"}
            </Button>
          </div>
        </>
      ) : (
        <form
          onSubmit={revisar}
          noValidate
          className="rounded-brand-lg border border-neutralCustom-100 bg-white p-6 shadow-sm"
        >
          <CamposPaquete
            {...{ producto, accion, valores, errores, catalogo, paquete, sugerido }}
            onCambio={cambiar}
          />
          <div className="mt-6 flex justify-end">
            <Button type="submit" variant="primary">
              Revisar
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Vender, renovar, ampliar o corregir un paquete, o vender una bolsa: datos, revisión y confirmación. */
export default function PaqueteAccionPage() {
  const { id, producto, accion } = useParams();
  const navigate = useNavigate();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const rutaPaquetes = `/admin/companies/${id}/edit?tab=paquetes`;
  const existe = producto in NOMBRE_PRODUCTO && accion in ACCIONES;

  useEffect(() => {
    if (!existe) return;
    const catalogo =
      producto === PUNTO_VENTA ? Promise.all([listPlanesPuntoVenta(), listBolsasPuntoVenta()]) : Promise.resolve([[], []]);
    Promise.all([getEmpresa(id), catalogo])
      .then(([empresa, [planes, bolsas]]) => setDatos({ empresa, catalogo: { planes, bolsas } }))
      .catch((err) => setError(err.message));
  }, [id, producto, existe]);

  const paquete = producto === DOCUMENTOS ? datos?.empresa.suscripcion : datos?.empresa.punto_venta;
  if (!existe || (datos && !accionesDisponibles(producto, paquete).includes(accion))) {
    return <Navigate to={rutaPaquetes} replace />;
  }

  return (
    <AdminLayout
      titulo={`${ACCIONES[accion].titulo} · ${NOMBRE_PRODUCTO[producto]}`}
      acciones={
        <Button variant="ghost" onClick={() => navigate(rutaPaquetes)}>
          Cancelar
        </Button>
      }
    >
      {datos ? (
        <Formulario
          key={`${producto}-${accion}`}
          {...datos}
          producto={producto}
          accion={accion}
          volver={({ message, type }) =>
            navigate(rutaPaquetes, { replace: true, state: { successMessage: message, toastType: type } })
          }
        />
      ) : error ? (
        <FormAlert>{error}</FormAlert>
      ) : (
        <FormSkeleton label="Cargando..." />
      )}
    </AdminLayout>
  );
}
