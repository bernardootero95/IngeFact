import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, FormAlert, FormSkeleton } from "@ingefact/ui";
import AdminLayout from "../../../components/AdminLayout";
import CampoTexto from "../../../components/CampoTexto";
import MargenEnVivo from "../components/MargenEnVivo";
import { errorDe, payloadDe, valoresDe } from "../catalogo";
import useComision from "../useComision";

/** Crear o editar un plan o una bolsa, según `config` (ver catalogo.js). */
export default function CatalogoFormPage({ config }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const comision = useComision();
  const [form, setForm] = useState(id ? null : valoresDe(config));
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!id) return;
    config
      .listar()
      .then((items) => {
        const item = items.find((i) => i.id === id);
        if (item) setForm(valoresDe(config, item));
        else setError("No se encontró: puede que el enlace esté mal.");
      })
      .catch((err) => setError(err.message));
  }, [config, id]);

  const cambiar = (campo) => (valor) => {
    setForm((prev) => ({ ...prev, [campo.id]: valor }));
    setErrores((prev) => ({ ...prev, [campo.id]: errorDe(campo, valor) }));
  };

  const guardar = async (e) => {
    e.preventDefault();
    const todos = Object.fromEntries(config.campos.map((c) => [c.id, errorDe(c, form[c.id])]));
    setErrores(todos);
    const primero = config.campos.find((c) => todos[c.id]);
    if (primero) {
      document.getElementById(primero.id)?.focus();
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const guardado = await config.guardar(payloadDe(config, form), id);
      navigate("/admin/planes", { state: { successMessage: `«${guardado.nombre}» quedó guardado.` } });
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  };

  return (
    <AdminLayout
      titulo={id ? "Editar" : config.tituloNuevo}
      descripcion={id ? "Los cambios aplican a las próximas ventas; lo ya vendido no se toca." : undefined}
      acciones={
        <Button variant="ghost" onClick={() => navigate("/admin/planes")}>
          Cancelar
        </Button>
      }
    >
      {!form ? (
        error ? <FormAlert>{error}</FormAlert> : <FormSkeleton label="Cargando..." />
      ) : (
        <form onSubmit={guardar} noValidate className="grid max-w-5xl grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <div className="rounded-brand-lg border border-neutralCustom-100 bg-white p-6 shadow-sm lg:col-span-2">
            <FormAlert className="mb-5">{error}</FormAlert>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {config.campos.map((campo) => {
                const { id: nombre, etiqueta, ...props } = campo;
                // Solo son reglas de validación: no van en el input.
                delete props.entero;
                delete props.opcional;
                delete props.inicial;
                return (
                  <CampoTexto
                    key={nombre}
                    id={nombre}
                    etiqueta={etiqueta}
                    valor={form[nombre]}
                    error={errores[nombre]}
                    onChange={cambiar(campo)}
                    {...props}
                  />
                );
              })}
            </div>
            <label className="mt-5 flex items-start gap-3 text-sm text-neutralCustom-700">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600"
                checked={form.activo}
                onChange={(e) => setForm((prev) => ({ ...prev, activo: e.target.checked }))}
              />
              {config.activo}
            </label>
            <div className="mt-6 flex justify-end">
              <Button type="submit" variant="primary" loading={guardando}>
                Guardar
              </Button>
            </div>
          </div>
          <MargenEnVivo {...config.paraMargen(form)} comision={comision} />
        </form>
      )}
    </AdminLayout>
  );
}
