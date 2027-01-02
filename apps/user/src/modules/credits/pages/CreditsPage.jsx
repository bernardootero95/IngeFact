import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { listCreditos } from "@ingefact/core-api";
import { Button, Pagination, TableSkeleton } from "@ingefact/ui";
import { ErrorDeCarga } from "../../inventory/components/Avisos";
import InventarioLayout from "../../inventory/components/InventarioLayout";
import { useSoloLectura } from "../../inventory/components/useSoloLectura";
import { pesos } from "../../inventory/inventario";
import AvisoCreditoVencido from "../components/AvisoCreditoVencido";
import TablaCreditos from "../components/TablaCreditos";
import { FILTROS } from "../creditos";

const TARJETA = "bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm";

export default function CreditsPage() {
  const navigate = useNavigate();
  const soloLectura = useSoloLectura();
  const [busqueda, setBusqueda] = useState("");
  const [consulta, setConsulta] = useState({ search: "", filtro: "todos", pagina: 1 });
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [cargando, setCargando] = useState(true);
  const espera = useRef(null);
  const ultima = useRef(0);

  const cargar = useCallback(async () => {
    // Solo cuenta la respuesta de la última consulta (al escribir rápido se cruzan).
    const turno = ++ultima.current;
    setCargando(true);
    setError(null);
    try {
      const respuesta = await listCreditos(consulta);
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
  const filtrada = consulta.search || consulta.filtro !== "todos";
  const desde = (consulta.pagina - 1) * (datos?.por_pagina ?? 50);

  return (
    <InventarioLayout
      titulo="Créditos"
      subtitulo="A quién le fías, cuánto te debe y qué está vencido."
      acciones={
        <Button variant="primary" disabled={soloLectura} onClick={() => navigate("/credits/new")}>
          Dar crédito a un cliente
        </Button>
      }
    >
      {soloLectura && <AvisoCreditoVencido />}
      {datos && (
        <dl className="mb-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className={`${TARJETA} p-4`}>
            <dt className="text-sm text-neutralCustom-500">Te deben</dt>
            <dd className="text-xl font-semibold tabular-nums text-neutralCustom-800">{pesos(datos.saldo)}</dd>
          </div>
          <div className={`${TARJETA} p-4`}>
            <dt className="text-sm text-neutralCustom-500">Vencido</dt>
            <dd className={`text-xl font-semibold tabular-nums ${datos.vencido > 0 ? "text-fiscal-danger" : "text-neutralCustom-800"}`}>
              {pesos(datos.vencido)}
            </dd>
          </div>
        </dl>
      )}
      <section aria-label="Créditos" className={TARJETA}>
        <div className="p-4 border-b border-neutralCustom-100 bg-neutralCustom-50/50 flex flex-col sm:flex-row gap-3">
          <input
            type="search"
            value={busqueda}
            onChange={(e) => buscar(e.target.value)}
            aria-label="Buscar cliente por nombre o documento"
            placeholder="Buscar cliente..."
            className="field w-full sm:w-80"
          />
          <select
            aria-label="Mostrar"
            value={consulta.filtro}
            onChange={(e) => setConsulta((c) => ({ ...c, filtro: e.target.value, pagina: 1 }))}
            className="field w-full sm:w-56"
          >
            {FILTROS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </div>
        {error ? (
          <ErrorDeCarga onReintentar={cargar}>No se pudieron cargar los créditos: {error}</ErrorDeCarga>
        ) : cargando ? (
          <TableSkeleton columns={5} label="Cargando créditos..." />
        ) : datos.items.length > 0 ? (
          <>
            <TablaCreditos items={datos.items} />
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
              {filtrada ? "No se encontraron clientes" : "Todavía no le das crédito a nadie"}
            </h3>
            <p className="text-sm text-neutralCustom-500 max-w-sm mx-auto">
              {filtrada
                ? "Prueba con otro nombre o cambia el filtro."
                : "Autoriza a un cliente con un cupo y un plazo. Lo que le factures a crédito aparecerá aquí."}
            </p>
          </div>
        )}
      </section>
    </InventarioLayout>
  );
}
