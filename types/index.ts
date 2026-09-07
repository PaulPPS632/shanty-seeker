import { SVGProps } from "react";

export type IconSvgProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

// Fila de la tabla `personas` (padron normalizado). El backend dejo de leer
// `padron_raw`, asi que ya no llegan `fecha_1` / `ubigeo` / `cod_*` crudos.
export interface Person {
  dni: string;
  paterno: string;
  materno: string;
  nombres: string;
  paterno_norm?: string | null;
  materno_norm?: string | null;
  fecha_nac: string;
  fecha_inscripcion?: string | null;
  fecha_2?: string | null;
  fecha_3?: string | null;
  distrito_id?: string | null;
  provincia_id?: string | null;
  departamento_id?: string | null;
  ubigeo_desc: string;
  ubigeo_origen?: string | null;
  direccion: string;
  madre: string;
  padre: string;
  estado_civil: any;
  cod_1?: string | null;
  cod_2?: string | null;
  foto?: string | null;
  sexo?: string | null;   // no existe en la tabla; la UI lo trata como opcional
}

// ---------- RUC / empresas ----------

export interface ActividadEconomica {
  tipo: "Principal" | "Secundaria";
  orden: number | null;
  ciiu: string;
  descripcion: string;
  crudo: string;
}

export interface ComprobanteElectronico {
  tipo: string;
  desde: string | null;
}

// GET /api/ruc/:ruc — ficha de SUNAT. Fechas en 'dd/mm/aaaa' tal como las da SUNAT.
export interface FichaRuc {
  ruc: string;
  razonSocial: string;
  tipoContribuyente: string | null;
  nombreComercial: string | null;
  fechaInscripcion: string | null;
  fechaInicioActividades: string | null;
  estado: string | null;
  condicion: string | null;
  domicilioFiscal: string | null;
  sistemaEmisionComprobante: string | null;
  actividadComercioExterior: string | null;
  sistemaContabilidad: string | null;
  actividadesEconomicas: ActividadEconomica[];
  comprobantesPago: string[];
  sistemaEmisionElectronica: string[];
  emisorElectronicoDesde: string | null;
  comprobantesElectronicos: ComprobanteElectronico[];
  afiliadoPleDesde: string | null;
  padrones: string[];
}

// GET /api/empresas — fila cruda de la tabla que se va poblando sola.
export interface EmpresaFila {
  ruc: string;
  razon_social: string | null;
  tipo_contribuyente: string | null;
  nombre_comercial: string | null;
  estado: string | null;
  condicion: string | null;
  domicilio_fiscal: string | null;
  consultado_en: string;
}

export interface ListadoEmpresas {
  total: number;
  limite: number;
  offset: number;
  resultados: EmpresaFila[];
}

// GET /api/ubigeo/{departamentos,provincias,distritos}
export interface UbigeoItem {
  id: string;
  nombre: string;
  provincia_id?: string;
  departamento_id?: string;
}

export type OrdenPersonas = "nombre_asc" | "nombre_desc" | "edad_asc" | "edad_desc";

// POST /api/padron/search — filtrado, ordenado y paginado en el backend.
// `totalAcotado` avisa que el conteo se corto en el tope (mostrar "10 000+").
export interface BusquedaPersonas {
  total: number;
  totalAcotado: boolean;
  limite: number;
  offset: number;
  resultados: Person[];
}

// GET /api/telefonos/dni/:dni — ya viene agrupado por numero desde el backend.
export interface TelefonoAgrupado {
  telefono: string;
  operador: string | null;
  plan: string | null;
  empresa: string | null;
  periodo: string | null;   // 'YYYY/MM', el mas reciente
  registros: number;        // filas crudas que respaldan el numero
}

// GET /api/telefonos/buscar?telefono=… — busqueda inversa, paginada.
export interface PersonaPorTelefono {
  persona: Person;
  coincidencia: TelefonoAgrupado;
}

export interface BusquedaTelefono {
  telefono: string;
  total: number;                     // DNIs distintos con ese numero
  resultados: PersonaPorTelefono[];  // pagina actual
}

// GET /api/trabajo?dni=… (planillas MTPE). FechaFin puede ser 'VIGENTE'.
export interface Empleo {
  RUC_TRABAJO: string;
  FechaInicio: string;
  FechaFin: string;
  RazonSocial: string | null;
  ActividadEconomica: string | null;
  Ocupacion: string | null;
  MotivoBaja: string | null;
}

export interface RipleyCampaign {
  acumulado: number;
  acumuladoUsado: number;
  disponibilidad: string;
  fechaInicioStr: string;
  fechaFinStr: string;
  cupones: any[];
  cuponesUsados: any[];
  id: number;
  codigo: number;
  nombre: string;
  fechA_INICIO: string;
  fechA_FIN: string;
  condicioN_GENERAL: string;
  urL_IMAGEN: string;
  flag: number;
  mensaje: string;
  campaniaTags: any[];
  promovars: Promovar[];
}

export interface Promovar {
  acumulado: number;
  acumuladoUsado: number;
  id: number;
  codigo: number;
  campaniA_ID: number;
  urL_IMAGEN: string;
  tipo: number;
  valor: number;
  cupones: Cupone[];
  cuponesUsados: any[];
}

export interface Cupone {
  valorPromovar: string;
  tipoPromovar: string;
  urlImagenPromovar: string;
  cuP_ID_CAMP: number;
  cuP_ID_PROMOVAR: number;
  cuP_NUM_DOC: string;
  cuP_NUM_CUPON: number;
  cuP_ESTADO: string;
  cuP_FEC_EMISION: string;
}
