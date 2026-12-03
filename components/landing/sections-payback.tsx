"use client";

/**
 * components/landing/sections-payback.tsx — «En cuánto recuperas la inversión» (2026-12-02, DECISIONS «El payback de la
 * propuesta»). Oculta al nacer; Ventas la prende con el ojito.
 *
 * Lo que decide vive en lib/business-cases/payback.ts (la suite unit solo mira `lib/**`). Acá solo se pinta:
 *  · lo que pierde el cliente hoy (la FOTO de la pérdida que validó, guardada en la data);
 *  · lo que invierte (de la Inversión del mismo documento, `ctx.propuesta.inversion`, sin IVA);
 *  · en cuántos meses lo recupera, la cuenta a la vista y un dibujo SVG ESTÁTICO (sin JS: igual en el PDF).
 * Los avisos y botones son chrome del editor: en el link y en el PDF no existen.
 */
import type { FC } from "react";
import { Editable } from "./inline";
import { landingLang, t, type LandingLang } from "./i18n";
import type { SectionProps } from "./types";
import { formatRango, type Rango } from "@/lib/landing/money";
import {
  calcularPayback,
  curvaDelPayback,
  estadoDeLaFoto,
  fotoDeLaPerdida,
  perdidaGuardada,
  textoDeMeses,
  type PaybackData,
  type ResultadoDelPayback,
} from "@/lib/business-cases/payback";

const fijo = (n: number): Rango => ({ min: n, max: n });

export const PaybackSection: FC<SectionProps<PaybackData>> = ({ data, ctx, editable, onChange }) => {
  const lang = landingLang(ctx.lang);
  const d: PaybackData = data ?? {};
  const set = (next: Partial<PaybackData>) => onChange?.({ ...d, ...next });
  const foto = perdidaGuardada(d);
  const hoy = editable ? (ctx.propuesta?.perdidaValidada ?? null) : null;
  const estadoFoto = editable ? estadoDeLaFoto(d, hoy) : null;
  const r = calcularPayback(d, ctx.propuesta?.inversion ?? null);
  /* En lectura, `paybackVacio` ya dejó afuera todo lo que no da meses (no se llega acá). La guarda repite la regla por si
     el motor cambia: sin meses, el cliente no ve el título prometiendo un payback. */
  if (!editable && r.tipo !== "ok") return null;

  return (
    <div className="stl-pb">
      {editable && estadoFoto && <AvisoDeLaFoto estado={estadoFoto} hoy={hoy} onTraer={() => hoy && set({ perdida: fotoDeLaPerdida(hoy) })}
        onQuitar={() => set({ perdida: undefined, monedaConfirmada: undefined })} />}
      {editable && foto && <AvisoDelCalculo r={r} onConfirmar={(m) => set({ monedaConfirmada: m })} />}
      {editable && foto && r.tipo !== "ok" && (
        <p className="stl-pb-nota">Mientras no haya meses, el cliente no ve esta sección aunque el ojo esté abierto.</p>
      )}

      {foto && ((d.intro ?? "").trim() || editable) && (
        <Editable as="p" className="stl-intro" editable={editable} value={d.intro ?? ""}
          placeholder="Una frase sobre lo que el cliente deja de perder (opcional)…" onCommit={(v) => set({ intro: v })} />
      )}

      {foto && (
        <div className="stl-fp-resumen">
          <div className="stl-fp-card">
            <span className="stl-fp-card-label">{t(lang, "pbPierdes")}</span>
            <span className="stl-fp-card-value">{foto.cifra}</span>
            <span className="stl-fp-card-note">{foto.rotulo}</span>
          </div>
          {r.tipo === "ok" && (
            <div className="stl-fp-card">
              <span className="stl-fp-card-label">{t(lang, "pbInversion")}</span>
              <span className="stl-fp-card-value">{formatRango(r.inicial, r.moneda)}</span>
              <span className="stl-fp-card-note">
                {r.alMes ? `+ ${formatRango(r.alMes, r.moneda)} ${t(lang, "alMes")} · ` : ""}
                {t(lang, "pbSinIva")}
              </span>
            </div>
          )}
          {r.tipo === "ok" && (
            <div className="stl-fp-card is-total">
              <span className="stl-fp-card-label">{t(lang, "pbRecuperas")}</span>
              <span className="stl-fp-card-value">
                {`${textoDeMeses(r.meses, lang)} ${t(lang, r.meses.max === 1 ? "pbMes" : "pbMeses")}`}
              </span>
              <span className="stl-fp-card-note">{t(lang, "pbConLoQueDejas")}</span>
            </div>
          )}
        </div>
      )}

      {r.tipo === "ok" && <Curva r={r} lang={lang} />}

      {foto && (
        <dl className="stl-pb-cuentas">
          <div>
            <dt>{t(lang, "pbCuentaDeLaPerdida")}</dt>
            <dd>{foto.cuenta}</dd>
          </div>
          {r.tipo === "ok" && (
            <div>
              <dt>{t(lang, "pbLaCuenta")}</dt>
              <dd>{cuentaDelPayback(r, foto.cifra, lang)}</dd>
            </div>
          )}
        </dl>
      )}

      {foto && ((d.nota ?? "").trim() || editable) && (
        <Editable as="p" className="stl-pb-nota" editable={editable} value={d.nota ?? ""}
          placeholder="Nota (opcional): de dónde sale la cifra, qué no cuenta…" onCommit={(v) => set({ nota: v })} />
      )}
    </div>
  );
};

/** «US$30,000 ÷ (US$ 15.000 al mes − US$3,000 al mes) = 2,5 meses». La pérdida, escrita igual que en su tarjeta. */
function cuentaDelPayback(r: Extract<ResultadoDelPayback, { tipo: "ok" }>, cifra: string, lang: LandingLang): string {
  const m = (x: Rango) => formatRango(x, r.moneda);
  const perdida = cifra;
  const divisor = r.alMes ? `(${perdida} ${t(lang, "alMes")} − ${m(r.alMes)} ${t(lang, "alMes")})` : `${perdida} ${t(lang, "alMes")}`;
  return `${m(r.inicial)} ÷ ${divisor} = ${textoDeMeses(r.meses, lang)} ${t(lang, r.meses.max === 1 ? "pbMes" : "pbMeses")}`;
}

/** El dibujo: lo recuperado menos lo invertido, mes a mes. SVG estático (va igual al PDF). */
function Curva({ r, lang }: { r: Extract<ResultadoDelPayback, { tipo: "ok" }>; lang: LandingLang }) {
  const curva = curvaDelPayback(r);
  if (!curva) return null; // más allá del horizonte: quedan los meses escritos, sin un punto donde no está
  const { horizonte, puntos, cruce } = curva;
  const W = 640;
  const H = 200;
  const pad = { l: 12, r: 12, t: 16, b: 28 };
  const ys = puntos.map((p) => p.saldo);
  const yMin = Math.min(...ys, 0);
  const yMax = Math.max(...ys, 0);
  const x = (mes: number) => pad.l + (mes / horizonte) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + ((yMax - v) / (yMax - yMin || 1)) * (H - pad.t - pad.b);
  const linea = puntos.map((p, i) => `${i ? "L" : "M"}${x(p.mes).toFixed(1)},${y(p.saldo).toFixed(1)}`).join(" ");
  const cx = x(Math.min(cruce, horizonte));
  const marcas = [0, Math.round(horizonte / 2), horizonte];
  return (
    <figure className="stl-pb-curva">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${t(lang, "pbRecuperas")} ${textoDeMeses(r.meses, lang)} ${t(lang, "pbMeses")}`}>
        <rect x={pad.l} y={y(0)} width={W - pad.l - pad.r} height={Math.max(0, H - pad.b - y(0))} fill="#FBF1E4" />
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="#b9cdf0" strokeWidth={1} />
        <line x1={cx} x2={cx} y1={pad.t} y2={H - pad.b} stroke="#E8481C" strokeWidth={1.5} strokeDasharray="4 4" />
        <path d={linea} fill="none" stroke="#0B58D3" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={cx} cy={y(0)} r={5} fill="#E8481C" />
        {marcas.map((mes) => (
          <text key={mes} x={x(mes)} y={H - 8} fontSize={11} fill="#5B6B95" textAnchor={mes === 0 ? "start" : mes === horizonte ? "end" : "middle"}>
            {`${t(lang, "pbMesCorto")} ${mes}`}
          </text>
        ))}
      </svg>
      <figcaption>{t(lang, "pbCurva")}</figcaption>
    </figure>
  );
}

/** Chrome del editor: si hay pérdida validada para traer, si cambió o si ya no está validada. */
function AvisoDeLaFoto({
  estado, hoy, onTraer, onQuitar,
}: {
  estado: ReturnType<typeof estadoDeLaFoto>;
  hoy: { cifra: string; rotulo: string } | null;
  onTraer: () => void;
  onQuitar: () => void;
}) {
  if (estado === "al-dia") return null;
  return (
    <div className="stl-fp-edit stl-pb-edit">
      {estado === "sin-foto-sin-perdida" && (
        <span className="stl-fp-edit-aviso">
          La preventa no tiene una pérdida validada con el cliente: esta sección no se muestra. Se valida en la preventa, en
          «Qué pasa si no actúa» › «Validada con el cliente».
        </span>
      )}
      {estado === "para-traer" && hoy && (
        <>
          <span className="stl-fp-edit-aviso">{`La preventa tiene una pérdida validada con el cliente: ${hoy.cifra} ${hoy.rotulo}.`}</span>
          <button type="button" className="stl-add" onClick={onTraer}>Usar la pérdida validada</button>
        </>
      )}
      {estado === "cambio" && hoy && (
        <>
          <span className="stl-fp-edit-aviso is-error">{`La pérdida validada cambió en la preventa: hoy es ${hoy.cifra} ${hoy.rotulo}.`}</span>
          <button type="button" className="stl-add" onClick={onTraer}>Actualizar</button>
        </>
      )}
      {estado === "ya-no-validada" && (
        <>
          <span className="stl-fp-edit-aviso is-error">
            La pérdida ya no está validada en la preventa: lo que ves es la última foto. Quítala o vuelve a validarla.
          </span>
          <button type="button" className="stl-add" onClick={onQuitar}>Quitar la pérdida</button>
        </>
      )}
    </div>
  );
}

/** Chrome del editor: por qué no hay cifra, y la confirmación de la moneda cuando la pérdida no la dice. */
function AvisoDelCalculo({ r, onConfirmar }: { r: ResultadoDelPayback; onConfirmar: (moneda: string) => void }) {
  const texto: Partial<Record<ResultadoDelPayback["tipo"], string>> = {
    "sin-inversion": "Pon los montos en «Inversión» para calcular en cuánto se recupera.",
    "sin-pago-inicial":
      "La Inversión solo tiene pagos que se repiten: no hay una inversión inicial que recuperar, así que el cliente no ve esta sección.",
    "inversion-sin-moneda": "Elige la moneda en «Inversión» para calcular en cuánto se recupera.",
  };
  if (r.tipo === "montos-por-definir") {
    return (
      <div className="stl-fp-edit stl-pb-edit">
        <span className="stl-fp-edit-aviso is-error">
          {`En «Inversión» hay ${r.pendientes === 1 ? "una línea" : `${r.pendientes} líneas`} con un monto que no se puede sumar: el payback saldría más corto de lo real, así que no se calcula ni se muestra.`}
        </span>
      </div>
    );
  }
  if (r.tipo === "moneda-distinta") {
    return (
      <div className="stl-fp-edit stl-pb-edit">
        <span className="stl-fp-edit-aviso is-error">
          {`La pérdida está en ${r.dePerdida} y la Inversión en ${r.deInversion}. No se convierte: sin la misma moneda no hay cifra de payback.`}
        </span>
      </div>
    );
  }
  if (r.tipo === "moneda-sin-confirmar") {
    return (
      <div className="stl-fp-edit stl-pb-edit">
        <span className="stl-fp-edit-aviso">{`La pérdida no dice en qué moneda está. ¿Está en ${r.deInversion}, como la Inversión?`}</span>
        <button type="button" className="stl-add" onClick={() => onConfirmar(r.deInversion)}>{`Sí, está en ${r.deInversion}`}</button>
      </div>
    );
  }
  if (r.tipo === "no-se-recupera") {
    return (
      <div className="stl-fp-edit stl-pb-edit">
        <span className="stl-fp-edit-aviso is-error">
          {`Lo que se paga cada mes (${formatRango(r.alMes, r.moneda)}) alcanza la pérdida de ${formatRango(fijo(r.perdidaAlMes), r.moneda)} al mes: la inversión no se recupera, así que no se muestran meses.`}
        </span>
      </div>
    );
  }
  const msg = texto[r.tipo];
  return msg ? (
    <div className="stl-fp-edit stl-pb-edit">
      <span className="stl-fp-edit-aviso">{msg}</span>
    </div>
  ) : null;
}
