/**
 * lib/diseno-integracion/ejemplo.ts — el EJEMPLO del formato: Almacenes Ceiba, una empresa inventada con un caso de retail
 * como el que vende Smarteam (el de CEMACO: el negocio como centro). Es el diseño aprobado en Claude Design el 4 dic
 * (https://claude.ai/artifact/PLqKLmkd1MREJWjNkEGEHP). Lo usan las pruebas de los diagramas y el simulacro; nunca se
 * escribe en un documento de un cliente.
 */
import type { EspecificacionDeLaHistoria, EspecificacionDelModelo, EspecificacionDeLaSecuencia } from "./diagramas";

export const HISTORIA_DE_EJEMPLO: EspecificacionDeLaHistoria = {
  persona: "Ana",
  pasos: [
    { n: "1", zona: "La compra", sistema: "Ana", titulo: "Ana compra 3 productos", detalle: "en Ceiba Zona 10, con su DPI" },
    { n: "2", zona: "La compra", sistema: "POS de las tiendas", titulo: "El POS registra la venta", detalle: "#48213 · Q 1,240" },
    { n: "3", zona: "El negocio, en HubSpot", sistema: "ERP", titulo: "El ERP emite la factura", detalle: "FEL A-99812" },
    { n: "4", zona: "El negocio, en HubSpot", sistema: "HubSpot", titulo: "Negocio «Compra #48213»", detalle: "3 productos · factura · Ana · tienda" },
    { n: "5", zona: "El negocio, en HubSpot", sistema: "HubSpot", titulo: "Vista 360 de Ana", detalle: "3 compras · Q 4,870 · Zona 10" },
    { n: "6", zona: "La siguiente compra", sistema: "HubSpot", titulo: "Un correo a los 30 días", detalle: "cuidado del sartén + cupón" },
    { n: "7", zona: "La siguiente compra", sistema: "Ana", titulo: "Ana vuelve y compra", detalle: "en línea, con el cupón" },
  ],
  caminos: [
    { de: "1", a: "2", estado: "", rotulo: "" },
    { de: "2", a: "3", estado: "", rotulo: "la venta, para facturar" },
    { de: "2", a: "4", estado: "roto", rotulo: "Roto: hoy no llega" },
    { de: "3", a: "4", estado: "", rotulo: "la factura" },
    { de: "4", a: "5", estado: "", rotulo: "" },
    { de: "5", a: "6", estado: "", rotulo: "a los 30 días" },
    { de: "6", a: "7", estado: "", rotulo: "un cupón" },
    { de: "7", a: "1", estado: "", rotulo: "otra compra, otro negocio" },
  ],
};

export const MODELO_DE_EJEMPLO: EspecificacionDelModelo = {
  objetos: [
    { nombre: "Negocio", tipo: "estándar", llave: "id_venta (única)", campos: "pipeline Compras · amount · monto_devuelto · canal", ejemplo: "«Compra #48213»", centro: "sí" },
    { nombre: "Contacto", tipo: "estándar", llave: "dpi (única), si no email", campos: "", ejemplo: "Ana Martínez", centro: "" },
    { nombre: "Factura", tipo: "estándar", llave: "numero_fel (única)", campos: "tipo: factura | nota_credito", ejemplo: "FEL A-99812", centro: "" },
    { nombre: "Punto de venta", tipo: "personalizado", llave: "codigo_tienda (única)", campos: "nombre · ciudad", ejemplo: "14 tiendas + «En línea»", centro: "" },
    { nombre: "Empresa", tipo: "estándar", llave: "nit (única)", campos: "", ejemplo: "solo si compra con NIT", centro: "" },
    { nombre: "Líneas de pedido", tipo: "estándar", llave: "", campos: "sku · quantity · price", ejemplo: "sartén, olla, pinzas", centro: "" },
  ],
  asociaciones: [
    { de: "Contacto", a: "Negocio", cardinalidad_de: "1", cardinalidad_a: "N", verbo: "compra" },
    { de: "Negocio", a: "Factura", cardinalidad_de: "1", cardinalidad_a: "1..N", verbo: "facturas y notas de crédito" },
    { de: "Negocio", a: "Punto de venta", cardinalidad_de: "N", cardinalidad_a: "1", verbo: "se vendió en" },
    { de: "Empresa", a: "Negocio", cardinalidad_de: "0..1", cardinalidad_a: "N", verbo: "si compra con NIT" },
    { de: "Negocio", a: "Líneas de pedido", cardinalidad_de: "1", cardinalidad_a: "N", verbo: "lleva" },
    { de: "Empresa", a: "Contacto", cardinalidad_de: "1", cardinalidad_a: "N", verbo: "" },
  ],
};

export const SECUENCIA_DE_EJEMPLO: EspecificacionDeLaSecuencia = {
  participantes: ["POS", "API de Smarteam", "HubSpot"],
  mensajes: [
    { de: "POS", a: "API de Smarteam", texto: "POST /ventas: la venta cerrada", respuesta: "" },
    { de: "API de Smarteam", a: "HubSpot", texto: "busca el contacto por DPI, si no por correo", respuesta: "" },
    { de: "HubSpot", a: "API de Smarteam", texto: "contacto 9912 (si no existe, lo crea)", respuesta: "sí" },
    { de: "API de Smarteam", a: "HubSpot", texto: "upsert del negocio por id_venta", respuesta: "" },
    { de: "API de Smarteam", a: "HubSpot", texto: "crea las 3 líneas de pedido (batch)", respuesta: "" },
    { de: "API de Smarteam", a: "HubSpot", texto: "asocia contacto, punto de venta y líneas", respuesta: "" },
    { de: "API de Smarteam", a: "POS", texto: "200 · id del negocio", respuesta: "sí" },
  ],
};
