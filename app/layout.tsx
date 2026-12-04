import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Geist, Geist_Mono, JetBrains_Mono, Montserrat, Open_Sans, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import "react-day-picker/style.css";
import { ToastProvider } from "@/components/ui/Toast";
import { UndoProvider } from "@/components/ui/UndoProvider";
import NotificationsInit from "@/components/notifications/NotificationsInit";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Design system del landing de Kickoff (Smarteam). Solo se usan dentro de
// `.kickoff-landing` vía sus CSS variables; no cambian la fuente del resto de la app.
//
// C-15 (2026-09-04): `preload: false` en las tres familias de landing. El layout raíz las
// declara para TODA la app, y con el default Next emitía un <link rel="preload"> por archivo
// de fuente en cada página interna —donde ninguna se usa—. Sin preload la @font-face queda
// igual (la landing y las vistas externas la piden cuando la necesitan, con `display: swap`);
// solo desaparece la descarga anticipada en las páginas que no la usan. Geist sigue con
// preload: es la fuente de la app.
const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
  preload: false,
});

const openSans = Open_Sans({
  variable: "--font-open-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  preload: false,
});

// Línea gráfica Smarteam (retema 2026-07): familia ÚNICA de las landings
// cliente-facing (BC/Kickoff/Desarrollo/website). Solo la consumen los scopes
// `.stl` y `.kickoff-landing` vía var(--font-jakarta) — la app interna no cambia.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
  preload: false,
});

// La letra de los datos técnicos del aspecto EDITORIAL del motor de documentos (2026-12-04, el diseño de la integración
// aprobado en Claude Design): las llaves, las cifras y los mensajes de ejemplo. Solo `.stl.stl-editorial` la usa.
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "Nexus",
  description: "Nexus — planifica y ejecuta tu implementación de HubSpot con IA",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Fuente de verdad del tema: cookie `nexus-theme` leída en el server → la clase `light`
  // se renderiza ya en el HTML inicial (autoritativa, sin parpadeo). Default: claro.
  const theme = (await cookies()).get("nexus-theme")?.value === "dark" ? "dark" : "light";

  return (
    <html lang="es" className={theme === "light" ? "light" : ""} suppressHydrationWarning>
      <head>
        {/*
         * Migración/fallback de una sola pasada (corre ANTES del paint): si todavía no hay
         * cookie `nexus-theme` pero existe el legacy localStorage('theme'), lo respeta,
         * corrige la clase y escribe la cookie para que el próximo SSR sea autoritativo.
         * Cubre a los usuarios actuales (su tema vivía solo en localStorage) sin flash.
         */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(!document.cookie.includes('nexus-theme=')){var t=localStorage.getItem('theme'),d=t==='dark';document.documentElement.classList.toggle('light',!d);document.cookie='nexus-theme='+(d?'dark':'light')+';path=/;max-age=31536000;SameSite=Lax';}}catch(e){}`,
          }}
        />
      </head>
      {/* `suppressHydrationWarning` SOLO acá, en el <body>, y por un motivo concreto: varias
          extensiones del navegador le agregan atributos propios (ColorZilla escribe
          `cz-shortcut-listen`, y hay gestores de contraseñas y traductores que hacen lo
          mismo) ANTES de que React hidrate. El servidor no los puso, el cliente los ve, y
          React reporta un error de hidratación que no viene del código y que nadie puede
          arreglar — solo entrena a ignorar la consola, que es el costo real.
          Es acotado a este elemento: adentro del árbol los errores de hidratación siguen
          reportándose normalmente, así que los de verdad no se tapan. */}
      <body
        suppressHydrationWarning
        className={`${geistSans.variable} ${geistMono.variable} ${montserrat.variable} ${openSans.variable} ${jakarta.variable} ${jetbrainsMono.variable} antialiased`}
      >
        <ToastProvider>
          <UndoProvider>
            {children}
            <NotificationsInit />
          </UndoProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
