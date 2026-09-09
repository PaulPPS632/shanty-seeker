"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Input } from "@heroui/input";
import { Button } from "@heroui/button";
import { Chip } from "@heroui/chip";
import { Spinner } from "@heroui/spinner";
import { addToast } from "@heroui/toast";
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  useDisclosure,
} from "@heroui/modal";

import { createClient } from "@/utils/supabase/client";

interface UsuarioFila {
  user_id: string;
  email: string | null;
  rol: string;
  saldo: number;
  total_gastado: number;
  total_recibido: number;
  creado_en: string;
  ultimo_acceso: string | null;
}

interface Resumen {
  usuarios: number;
  admins: number;
  saldo_total: number;
  gastado_hoy: number;
  consultas_hoy: number;
  rechazos_hoy: number;
  reservas_colgadas: number;
}

interface Movimiento {
  id: number;
  creado_en: string;
  tipo: string;
  estado: string;
  accion: string;
  objetivo: string | null;
  origen: string | null;
  delta: number;
  saldo_posterior: number;
}

const fecha = (s: string | null) =>
  s ? new Date(s).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" }) : "—";

export default function AdminPanel({ miId }: { miId: string }) {
  const supabase = useMemo(() => createClient(), []);

  const [usuarios, setUsuarios] = useState<UsuarioFila[]>([]);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [cargando, setCargando] = useState(true);

  const [elegido, setElegido] = useState<UsuarioFila | null>(null);
  const [monto, setMonto] = useState("100");
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const recarga = useDisclosure();

  const [movimientos, setMovimientos] = useState<Movimiento[] | null>(null);
  const detalle = useDisclosure();

  const cargar = useCallback(
    async (q: string) => {
      setCargando(true);

      const [{ data: filas, error }, { data: res }] = await Promise.all([
        supabase.rpc("admin_listar_usuarios", { p_busqueda: q || null }),
        supabase.rpc("admin_resumen"),
      ]);

      setCargando(false);

      if (error) {
        addToast({ title: "No se pudo cargar", description: error.message, color: "danger" });

        return;
      }

      setUsuarios((filas ?? []) as UsuarioFila[]);
      if (res) setResumen(res as Resumen);
    },
    [supabase],
  );

  useEffect(() => {
    cargar("");
  }, [cargar]);

  const abrirRecarga = (u: UsuarioFila) => {
    setElegido(u);
    setMonto("100");
    setNota("");
    recarga.onOpen();
  };

  const confirmarRecarga = async () => {
    if (!elegido) return;

    const n = Number(monto);

    if (!Number.isInteger(n) || n === 0) {
      addToast({ title: "Monto inválido", description: "Un entero distinto de 0.", color: "warning" });

      return;
    }

    setGuardando(true);
    const { data, error } = await supabase.rpc("admin_otorgar_creditos", {
      p_user_id: elegido.user_id,
      p_monto: n,
      p_nota: nota || null,
    });

    setGuardando(false);

    // Las RPC del panel devuelven TABLE(...): supabase-js lo entrega como array.
    const r = Array.isArray(data) ? data[0] : data;

    if (error || !r?.ok) {
      addToast({
        title: "No se pudo recargar",
        description: error?.message ?? r?.motivo ?? "Error desconocido",
        color: "danger",
      });

      return;
    }

    addToast({
      title: `${n > 0 ? "+" : ""}${n} créditos`,
      description: `${elegido.email} queda con ${r.saldo_final}.`,
      color: "success",
    });
    recarga.onClose();
    cargar(busqueda);
  };

  const cambiarRol = async (u: UsuarioFila) => {
    const nuevo = u.rol === "ADMIN" ? "USER" : "ADMIN";
    const { data, error } = await supabase.rpc("admin_cambiar_rol", {
      p_user_id: u.user_id,
      p_rol: nuevo,
    });
    const r = Array.isArray(data) ? data[0] : data;

    if (error || !r?.ok) {
      addToast({
        title: "No se pudo cambiar el rol",
        description:
          r?.motivo === "no_puedes_degradarte"
            ? "No podés quitarte a vos mismo el rol de admin."
            : (error?.message ?? r?.motivo ?? "Error"),
        color: "danger",
      });

      return;
    }

    addToast({ title: `${u.email} ahora es ${nuevo}`, color: "success" });
    cargar(busqueda);
  };

  const verMovimientos = async (u: UsuarioFila) => {
    setElegido(u);
    setMovimientos(null);
    detalle.onOpen();

    const { data, error } = await supabase.rpc("admin_movimientos", {
      p_user_id: u.user_id,
      p_limite: 50,
    });

    if (error) {
      addToast({ title: "No se pudieron cargar los movimientos", color: "danger" });
      setMovimientos([]);

      return;
    }

    setMovimientos((data ?? []) as Movimiento[]);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="text-xl font-bold">Administración</h1>
      <p className="mt-1 text-sm text-default-500">
        Créditos y roles. Cada acción queda registrada en el libro mayor.
      </p>

      {resumen && (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { k: "Usuarios", v: resumen.usuarios },
            { k: "Admins", v: resumen.admins },
            { k: "Saldo total", v: resumen.saldo_total },
            { k: "Gastado hoy", v: resumen.gastado_hoy },
            { k: "Consultas hoy", v: resumen.consultas_hoy },
            { k: "Sin saldo hoy", v: resumen.rechazos_hoy },
          ].map((c) => (
            <div key={c.k} className="rounded-md border border-divider px-3 py-2">
              <p className="text-[10px] font-semibold tracking-widest text-default-500">
                {c.k.toUpperCase()}
              </p>
              <p className="mt-0.5 text-xl font-bold tabular-nums">{c.v}</p>
            </div>
          ))}
        </div>
      )}

      {resumen && resumen.reservas_colgadas > 0 && (
        <p className="mt-3 rounded-md border border-warning-500 px-3 py-2 text-sm text-warning-500">
          {resumen.reservas_colgadas} reserva(s) sin liquidar de hace más de 15 min. Corré{" "}
          <code>select public.creditos_barrer_reservas();</code> para devolverlas.
        </p>
      )}

      <div className="mt-6 flex gap-2">
        <Input
          placeholder="Buscar por email…"
          size="sm"
          value={busqueda}
          onKeyDown={(e) => e.key === "Enter" && cargar(busqueda)}
          onValueChange={setBusqueda}
        />
        <Button size="sm" onPress={() => cargar(busqueda)}>
          Buscar
        </Button>
      </div>

      <div className="mt-4 overflow-x-auto rounded-md border border-divider">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-divider text-left text-[11px] uppercase tracking-wider text-default-500">
            <tr>
              <th className="px-3 py-2 font-semibold">Email</th>
              <th className="px-3 py-2 font-semibold">Rol</th>
              <th className="px-3 py-2 text-right font-semibold">Saldo</th>
              <th className="px-3 py-2 text-right font-semibold">Gastado</th>
              <th className="px-3 py-2 font-semibold">Último acceso</th>
              <th className="px-3 py-2 font-semibold">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {cargando && (
              <tr>
                <td className="px-3 py-8 text-center" colSpan={6}>
                  <Spinner size="sm" />
                </td>
              </tr>
            )}

            {!cargando && usuarios.length === 0 && (
              <tr>
                <td className="px-3 py-8 text-center text-default-500" colSpan={6}>
                  Sin resultados.
                </td>
              </tr>
            )}

            {!cargando &&
              usuarios.map((u) => (
                <tr key={u.user_id} className="border-b border-divider last:border-0">
                  <td className="px-3 py-2">
                    {u.email}
                    {u.user_id === miId && (
                      <span className="ml-2 text-[10px] text-default-500">(vos)</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <Chip color={u.rol === "ADMIN" ? "warning" : "default"} size="sm" variant="flat">
                      {u.rol}
                    </Chip>
                  </td>
                  <td className="px-3 py-2 text-right font-bold tabular-nums">{u.saldo}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-default-500">
                    {u.total_gastado}
                  </td>
                  <td className="px-3 py-2 text-default-500">{fecha(u.ultimo_acceso)}</td>
                  <td className="px-3 py-2">
                    <div className="flex gap-1">
                      <Button color="primary" size="sm" variant="flat" onPress={() => abrirRecarga(u)}>
                        Créditos
                      </Button>
                      <Button size="sm" variant="light" onPress={() => verMovimientos(u)}>
                        Historial
                      </Button>
                      <Button
                        isDisabled={u.user_id === miId}
                        size="sm"
                        variant="light"
                        onPress={() => cambiarRol(u)}
                      >
                        {u.rol === "ADMIN" ? "Quitar admin" : "Hacer admin"}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <Modal isOpen={recarga.isOpen} onOpenChange={recarga.onOpenChange}>
        <ModalContent>
          <ModalHeader className="flex-col items-start gap-0">
            <span>Ajustar créditos</span>
            <span className="text-sm font-normal text-default-500">{elegido?.email}</span>
          </ModalHeader>
          <ModalBody>
            <p className="text-sm text-default-500">
              Saldo actual: <b className="text-foreground">{elegido?.saldo}</b>. Un monto negativo
              descuenta; nunca deja el saldo por debajo de cero.
            </p>
            <Input
              label="Monto"
              size="sm"
              type="number"
              value={monto}
              onValueChange={setMonto}
            />
            <Input
              label="Nota (opcional)"
              placeholder="ej. pago mensual"
              size="sm"
              value={nota}
              onValueChange={setNota}
            />
          </ModalBody>
          <ModalFooter>
            <Button size="sm" variant="light" onPress={recarga.onClose}>
              Cancelar
            </Button>
            <Button color="primary" isLoading={guardando} size="sm" onPress={confirmarRecarga}>
              Aplicar
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <Modal isOpen={detalle.isOpen} scrollBehavior="inside" size="2xl" onOpenChange={detalle.onOpenChange}>
        <ModalContent>
          <ModalHeader className="flex-col items-start gap-0">
            <span>Movimientos</span>
            <span className="text-sm font-normal text-default-500">{elegido?.email}</span>
          </ModalHeader>
          <ModalBody>
            {movimientos === null && <Spinner size="sm" />}
            {movimientos?.length === 0 && (
              <p className="text-sm text-default-500">Sin movimientos.</p>
            )}
            {movimientos && movimientos.length > 0 && (
              <table className="w-full text-xs">
                <thead className="text-left text-default-500">
                  <tr>
                    <th className="py-1 font-semibold">Fecha</th>
                    <th className="py-1 font-semibold">Acción</th>
                    <th className="py-1 font-semibold">Buscó</th>
                    <th className="py-1 font-semibold">Origen</th>
                    <th className="py-1 text-right font-semibold">Δ</th>
                    <th className="py-1 text-right font-semibold">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {movimientos.map((m) => (
                    <tr key={m.id} className="border-t border-divider">
                      <td className="py-1 text-default-500">{fecha(m.creado_en)}</td>
                      <td className="py-1">{m.accion}</td>
                      <td className="py-1 font-mono">{m.objetivo ?? "—"}</td>
                      <td className="py-1 text-default-500">{m.origen ?? "—"}</td>
                      <td
                        className={`py-1 text-right tabular-nums ${m.delta < 0 ? "text-danger" : m.delta > 0 ? "text-success" : "text-default-400"}`}
                      >
                        {m.delta > 0 ? `+${m.delta}` : m.delta}
                      </td>
                      <td className="py-1 text-right tabular-nums">{m.saldo_posterior}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </ModalBody>
        </ModalContent>
      </Modal>
    </div>
  );
}
