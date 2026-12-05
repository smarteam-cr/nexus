import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./fonts/letras";
import "./globals.css";
import "react-day-picker/style.css";
import { ToastProvider } from "@/components/ui/Toast";
import { UndoProvider } from "@/components/ui/UndoProvider";
import NotificationsInit from "@/components/notifications/NotificationsInit";

// Las letras viven en el repo (2026-12-04): app/fonts/letras.ts, generado por scripts/bajar-letras.ts, las declara con
// next/font/local, y app/fonts/letras.css define las variables en el <body>. El build ya no las baja de Google
// (KNOWN-ERRORS: la descarga fallaba a ratos y tumbaba el deploy). Mismas familias, pesos, subconjuntos y variables que
// antes: Geist y Geist Mono son la app y se precargan; Montserrat, Open Sans, Plus Jakarta Sans y JetBrains Mono son de
// los documentos y de las páginas externas, sin precarga (C-15).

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
        className="antialiased"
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
