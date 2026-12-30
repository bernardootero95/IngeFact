import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  actualizarCotizacion,
  crearCotizacion,
  emitirCotizacion,
  getCliente,
  getCotizacion,
  listClientes,
  listProductos,
  listPublicReferenceTable,
} from "@ingefact/core-api";
import { fechaHoyColombia } from "@ingefact/utils";
import { sumarDias } from "../cotizaciones";
import { validarCotizacion } from "../pages/QuoteFormPage.validation";

const CLAVE_TEMPORAL = "ingefact:quote-form-draft";
const DIAS_VALIDEZ = 15;

/** Lo que se estaba escribiendo cuando el usuario salio a crear un cliente o
 * producto (misma idea que en InvoiceFormPage). Se lee una sola vez. */
function tomarProgreso(ruta) {
  const raw = sessionStorage.getItem(CLAVE_TEMPORAL);
  sessionStorage.removeItem(CLAVE_TEMPORAL);
  try {
    const progreso = raw ? JSON.parse(raw) : null;
    // De otra cotizacion que se dejo a medias: no debe caer en esta.
    return progreso?.ruta === ruta ? progreso : null;
  } catch {
    return null;
  }
}

function datosNuevos() {
  const hoy = fechaHoyColombia();
  return { fecha: hoy, validaHasta: sumarDias(hoy, DIAS_VALIDEZ), lineas: [], condiciones: "", notas: "" };
}

function datosDe(cotizacion) {
  return {
    fecha: cotizacion.fecha,
    validaHasta: cotizacion.valida_hasta,
    condiciones: cotizacion.condiciones || "",
    notas: cotizacion.notas || "",
    lineas: cotizacion.lineas.map((linea) => ({
      producto_id: linea.producto_id,
      cantidad: String(linea.cantidad),
      precio_unitario: String(linea.precio_unitario),
      producto: {
        id: linea.producto_id,
        codigo: linea.codigo,
        nombre: linea.descripcion,
        tributo: linea.tributo,
        tarifa_impuesto: linea.tarifa_impuesto,
        valor_impuesto_excluido: linea.valor_impuesto_excluido / linea.cantidad,
      },
    })),
  };
}

export default function useCotizacionForm() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();

  const [cliente, setCliente] = useState(null);
  const [datos, setDatos] = useState(datosNuevos);
  const [catalogos, setCatalogos] = useState(null);
  const [errores, setErrores] = useState({});
  const [errorCarga, setErrorCarga] = useState(null);
  const [errorGuardar, setErrorGuardar] = useState(null);
  const [guardando, setGuardando] = useState(null);
  // Si emitir falla despues de guardar, el siguiente intento no crea otra.
  const guardadaId = useRef(id || null);
  // StrictMode monta dos veces en desarrollo; el progreso se lee solo una.
  const iniciado = useRef(false);

  const cargar = useCallback(async () => {
    if (iniciado.current) return;
    iniciado.current = true;
    try {
      const [productos, clientes, tiposOrganizacion, regimenes, tributos, tiposIdentificacion, cotizacion] =
        await Promise.all([
          listProductos(),
          listClientes(),
          listPublicReferenceTable("tipos_organizacion"),
          listPublicReferenceTable("responsabilidades_fiscales"),
          listPublicReferenceTable("tributos"),
          listPublicReferenceTable("tipos_identificacion"),
          id ? getCotizacion(id) : null,
        ]);
      if (cotizacion && cotizacion.estado !== "borrador") {
        navigate(`/quotes/${id}`, { replace: true });
        return;
      }
      const progreso = tomarProgreso(location.pathname);
      const clienteId = location.state?.newClienteId || (progreso ? progreso.clienteId : cotizacion?.cliente_id);
      if (progreso) setDatos(progreso.datos);
      else if (cotizacion) setDatos(datosDe(cotizacion));
      if (clienteId) setCliente(await getCliente(clienteId));
      setCatalogos({ productos, clientes, tiposOrganizacion, regimenes, tributos, tiposIdentificacion });
    } catch (error) {
      setErrorCarga(error.message);
    }
  }, [id, location.pathname, location.state, navigate]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Valida solo los campos que se tocan; el resto espera a guardar.
  const cambiar = (cambios) => {
    const nuevos = { ...datos, ...cambios };
    setDatos(nuevos);
    const revision = validarCotizacion({ ...nuevos, clienteId: cliente?.id });
    const tocados = Object.keys(cambios);
    if (tocados.includes("fecha")) tocados.push("validaHasta");
    setErrores((prev) => ({ ...prev, ...Object.fromEntries(tocados.map((campo) => [campo, revision[campo]])) }));
  };

  const elegirCliente = (nuevo) => {
    setCliente(nuevo);
    setErrores((prev) => ({ ...prev, cliente: "" }));
  };

  const lineas = {
    agregar: (productoId, cantidad) => {
      const producto = catalogos.productos.find((p) => p.id === productoId);
      const nueva = {
        producto_id: productoId,
        cantidad: String(cantidad),
        precio_unitario: String(producto?.precio ?? ""),
        producto,
      };
      cambiar({ lineas: [...datos.lineas, nueva] });
    },
    quitar: (indice) => cambiar({ lineas: datos.lineas.filter((_, i) => i !== indice) }),
    editar: (indice, cambios) =>
      cambiar({ lineas: datos.lineas.map((linea, i) => (i === indice ? { ...linea, ...cambios } : linea)) }),
  };

  const irACrear = (destino) => {
    sessionStorage.setItem(CLAVE_TEMPORAL, JSON.stringify({ ruta: location.pathname, clienteId: cliente?.id || null, datos }));
    navigate(destino, { state: { returnTo: location.pathname } });
  };

  const guardar = async ({ emitir }) => {
    const revision = validarCotizacion({ ...datos, clienteId: cliente?.id });
    setErrores(revision);
    if (Object.values(revision).some(Boolean)) {
      setErrorGuardar("Revisa los campos marcados.");
      return;
    }
    setGuardando(emitir ? "emitir" : "borrador");
    setErrorGuardar(null);
    const payload = {
      cliente_id: cliente.id,
      fecha: datos.fecha,
      valida_hasta: datos.validaHasta,
      lineas: datos.lineas.map((linea) => ({
        producto_id: linea.producto_id,
        cantidad: Number(linea.cantidad),
        precio_unitario: Number(linea.precio_unitario),
      })),
      condiciones: datos.condiciones.trim() || null,
      notas: datos.notas.trim() || null,
    };
    try {
      const guardada = guardadaId.current
        ? await actualizarCotizacion(guardadaId.current, payload)
        : await crearCotizacion(payload);
      guardadaId.current = guardada.id;
      if (emitir) await emitirCotizacion(guardada.id);
      navigate(`/quotes/${guardada.id}`);
    } catch (error) {
      setErrorGuardar(error.message);
    } finally {
      setGuardando(null);
    }
  };

  return {
    editando: Boolean(id),
    cliente,
    datos,
    catalogos,
    errores,
    errorCarga,
    errorGuardar,
    guardando,
    productoNuevoId: location.state?.newProductoId,
    cambiar,
    elegirCliente,
    lineas,
    irACrear,
    guardar,
  };
}
