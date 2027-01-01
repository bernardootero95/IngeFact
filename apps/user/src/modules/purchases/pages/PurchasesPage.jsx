import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { listCompras } from "@ingefact/core-api";
import { Button, Pagination, TableSkeleton, ToastAlert } from "@ingefact/ui";
import { AvisoSoloLectura, ErrorDeCarga } from "../../inventory/components/Avisos";
import InventarioLayout from "../../inventory/components/InventarioLayout";
import { useSoloLectura } from "../../inventory/components/useSoloLectura";
import TablaCompras from "../components/TablaCompras";
import { ESTADOS } from "../compras";

const HECHO = { guardar: "Borrador guardado.", eliminar: "Borrador eliminado." };

export default function PurchasesPage() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const soloLectura = useSoloLectura();
  const [busqueda, setBusqueda] = useState("");
  const [consulta, setConsulta] = useState({ search: "", estado: "", pagina: 1 });
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState(HECHO[state?.hecho] ?? null);
  const espera = useRef(null);
  const ultima = useRef(0);

  const cargar = useCallback(async () => {
    // Solo cuenta la respuesta de la última consulta (al escribir rápido se cruzan).
    const turno = ++ultima.current;
    setCargando(true);
    setError(null);
    try {
      const respuesta = await listCompras(consulta);
      if (turno === ultima.current) setDatos(respuesta);
    } catch (err) {
      if (turno === ultima.current) setError(err.message);
    } finally {
      if (turno === ultima.current) setCargando(false);
    }
  }, [consulta]);

  useEffect(() => {
    cargar();
  }, [cargar]);
  useEffect(() => () => clearTimeout(espera.current), []);

  const buscar = (valor) => {
    setBusqueda(valor);
    clearTimeout(espera.current);
    espera.current = setTimeout(() => setConsulta((c) => ({ ...c, search: valor.trim(), pagina: 1 })), 300);
  };
  const filtrada = consulta.search || consulta.estado;
  const desde = (consulta.pagina - 1) * (datos?.por_pagina ?? 50);

  return (
    <InventarioLayout
      titulo="Compras"
      subtitulo="Lo que les compras a tus proveedores entra al inventario con su costo."
      acciones={
        <>
          <Button disabled={soloLectura} onClick={() => navigate("/purchases/new")}>Escribir a mano</Button>
          <Button variant="primary" disabled={soloLectura} onClick={() => navigate("/purchases/cufe")}>
            Registrar con CUFE
          </Button>
        </>
      }
    >
      {soloLectura && <AvisoSoloLectura />}
      <section aria-label="Compras" className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm">
        <div className="p-4 border-b border-neutralCustom-100 bg-neutralCustom-50/50 flex flex-col sm:flex-row gap-3">
          <input
            type="search"
            value={busqueda}
            onChange={(e) => buscar(e.target.value)}
            aria-label="Buscar por proveedor, NIT o número de factura"
            placeholder="Buscar por proveedor o factura..."
            className="field w-full sm:w-80"
          />
          <select
            aria-label="Estado"
            value={consulta.estado}
            onChange={(e) => setConsulta((c) => ({ ...c, estado: e.target.value, pagina: 1 }))}
            className="field w-full sm:w-48"
          >
            <option value="">Todos los estados</option>
            {Object.entries(ESTADOS).map(([id, { label }]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </div>
        {error ? (
          <ErrorDeCarga onReintentar={cargar}>No se pudieron cargar las compras: {error}</ErrorDeCarga>
        ) : cargando ? (
          <TableSkeleton columns={5} label="Cargando compras..." />
        ) : datos.items.length > 0 ? (
          <>
            <TablaCompras items={datos.items} soloLectura={soloLectura} />
            <Pagination
              page={consulta.pagina}
              totalPages={Math.ceil(datos.total / datos.por_pagina)}
              total={datos.total}
              from={desde + 1}
              to={desde + datos.items.length}
              pageSize={datos.por_pagina}
              onPage={(pagina) => setConsulta((c) => ({ ...c, pagina }))}
            />
          </>
        ) : (
          <div className="p-12 text-center">
            <h3 className="text-base font-semibold text-neutralCustom-800 mb-1">
              {filtrada ? "No se encontraron compras" : "Todavía no has registrado compras"}
            </h3>
            <p className="text-sm text-neutralCustom-500 max-w-sm mx-auto">
              {filtrada
                ? "Prueba con otro proveedor, número o estado."
                : "Con el CUFE de la factura electrónica se llena sola. Si no la tienes, escríbela a mano."}
            </p>
          </div>
        )}
      </section>
      <ToastAlert message={mensaje} type="success" onClose={() => setMensaje(null)} />
    </InventarioLayout>
  );
}
