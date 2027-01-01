import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { listInventario } from "@ingefact/core-api";
import { Button, Pagination, TableSkeleton } from "@ingefact/ui";
import { AvisoSoloLectura, ErrorDeCarga } from "../components/Avisos";
import InventarioLayout from "../components/InventarioLayout";
import ResumenInventario from "../components/ResumenInventario";
import TablaExistencias from "../components/TablaExistencias";
import { useSoloLectura } from "../components/useSoloLectura";
import { FILTROS } from "../inventario";

const VACIO = {
  todos: ["Todavía no manejas existencias", "Empieza con los productos que están en «Sin control», uno por uno o con un Excel."],
  bajas: ["Ningún producto está por agotarse", "Aquí aparecen los que llegan a la cantidad mínima que les pusiste."],
  agotados: ["Ningún producto está agotado", "Aquí aparecen los que se quedan en cero o por debajo."],
  sin_control: ["Todos tus productos manejan existencias", "Los productos nuevos aparecerán aquí hasta que escribas cuánto hay."],
};

export default function InventoryPage() {
  const navigate = useNavigate();
  const soloLectura = useSoloLectura();
  const [params, setParams] = useSearchParams();
  const pedido = params.get("filtro");
  const filtro = FILTROS.some((f) => f.id === pedido) ? pedido : "todos";
  const [busqueda, setBusqueda] = useState("");
  const [consulta, setConsulta] = useState({ search: "", pagina: 1 });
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
      const respuesta = await listInventario({ ...consulta, filtro });
      if (turno === ultima.current) setDatos(respuesta);
    } catch (err) {
      if (turno === ultima.current) setError(err.message);
    } finally {
      if (turno === ultima.current) setCargando(false);
    }
  }, [consulta, filtro]);

  useEffect(() => {
    cargar();
  }, [cargar]);
  useEffect(() => () => clearTimeout(espera.current), []);

  const buscar = (valor) => {
    setBusqueda(valor);
    clearTimeout(espera.current);
    espera.current = setTimeout(() => setConsulta({ search: valor.trim(), pagina: 1 }), 300);
  };
  const cambiarFiltro = (id) => {
    setConsulta((c) => ({ ...c, pagina: 1 }));
    setParams(id === "todos" ? {} : { filtro: id }, { replace: true });
  };

  const total = datos?.total ?? 0;
  const desde = (consulta.pagina - 1) * (datos?.por_pagina ?? 50);
  const [tituloVacio, textoVacio] = consulta.search
    ? ["No se encontraron productos", "Prueba con otro código, código de barras o nombre."]
    : VACIO[filtro];

  return (
    <InventarioLayout
      titulo="Inventario"
      subtitulo="Cuánto hay de cada producto y cuánto te costó."
      acciones={
        <>
          <Button variant="ghost" onClick={() => navigate("/inventory/settings")}>
            Configurar
          </Button>
          <Button variant="primary" disabled={soloLectura} onClick={() => navigate("/inventory/import")}>
            Cargar Excel
          </Button>
        </>
      }
    >
      {soloLectura && <AvisoSoloLectura />}
      <ResumenInventario resumen={datos?.resumen} filtro={filtro} onFiltro={cambiarFiltro} />
      <section aria-label="Productos" className="bg-white border border-neutralCustom-100 rounded-brand-lg shadow-sm">
        <div className="p-4 border-b border-neutralCustom-100 bg-neutralCustom-50/50">
          <input
            type="search"
            value={busqueda}
            onChange={(e) => buscar(e.target.value)}
            aria-label="Buscar por código, código de barras o nombre"
            placeholder="Buscar por código, barras o nombre..."
            className="field w-full sm:w-80"
          />
        </div>
        {error ? (
          <ErrorDeCarga onReintentar={cargar}>No se pudo cargar el inventario: {error}</ErrorDeCarga>
        ) : cargando ? (
          <TableSkeleton columns={5} label="Cargando inventario..." />
        ) : datos.items.length > 0 ? (
          <>
            <TablaExistencias items={datos.items} sinControl={filtro === "sin_control"} soloLectura={soloLectura} />
            <Pagination
              page={consulta.pagina}
              totalPages={Math.ceil(total / datos.por_pagina)}
              total={total}
              from={desde + 1}
              to={desde + datos.items.length}
              pageSize={datos.por_pagina}
              onPage={(pagina) => setConsulta((c) => ({ ...c, pagina }))}
            />
          </>
        ) : (
          <div className="p-12 text-center">
            <h3 className="text-base font-semibold text-neutralCustom-800 mb-1">{tituloVacio}</h3>
            <p className="text-sm text-neutralCustom-500 max-w-sm mx-auto">{textoVacio}</p>
            {filtro === "todos" && !consulta.search && datos.resumen.sin_control > 0 && (
              <Button variant="primary" className="mt-5" onClick={() => cambiarFiltro("sin_control")}>
                Ver productos sin control
              </Button>
            )}
          </div>
        )}
      </section>
    </InventarioLayout>
  );
}
