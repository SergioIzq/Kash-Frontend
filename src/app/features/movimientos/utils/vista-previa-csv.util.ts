export interface VistaPreviaCsv {
    delimitador: string;
    /** Valores que acepta el backend como columna: nombre de cabecera o índice 0-based. */
    columnas: { etiqueta: string; valor: string }[];
    filas: string[][];
}

export interface ColumnasAdivinadas {
    fecha?: string;
    concepto?: string;
    importe?: string;
    cargo?: string;
    abono?: string;
}

const BYTES_A_LEER = 64 * 1024;
const FILAS_DE_MUESTRA = 3;

/** Lee el principio del CSV en el navegador para enseñar sus columnas antes de enviarlo. */
export async function leerVistaPreviaCsv(fichero: File, opciones: { skipRows: number; hasHeader: boolean; delimiter?: string | null }): Promise<VistaPreviaCsv> {
    const texto = decodificar(await fichero.slice(0, BYTES_A_LEER).arrayBuffer());
    const lineas = texto
        .split(/\r?\n/)
        .filter((l) => l.trim().length > 0)
        .slice(opciones.skipRows);

    const delimitador = opciones.delimiter || detectarDelimitador(lineas[0] ?? '');
    const partidas = lineas.slice(0, FILAS_DE_MUESTRA + 1).map((l) => partirLinea(l, delimitador));
    const ancho = Math.max(0, ...partidas.map((p) => p.length));

    if (opciones.hasHeader && partidas.length) {
        const [cabecera, ...filas] = partidas;
        return {
            delimitador,
            columnas: cabecera.map((nombre, i) => ({ etiqueta: nombre || `Columna ${i}`, valor: nombre || String(i) })),
            filas
        };
    }

    return {
        delimitador,
        columnas: Array.from({ length: ancho }, (_, i) => ({ etiqueta: `Columna ${i}`, valor: String(i) })),
        filas: partidas.slice(0, FILAS_DE_MUESTRA)
    };
}

/** Propone qué columna es cada dato a partir de los nombres de cabecera habituales de los bancos. */
export function adivinarColumnas(columnas: { etiqueta: string; valor: string }[]): ColumnasAdivinadas {
    const buscar = (patron: RegExp) => columnas.find((c) => patron.test(normalizar(c.etiqueta)))?.valor;
    const concepto = buscar(/concepto|descripcion|detalle|movimiento|description/);
    // CaixaBank (y otros) separan el comercio en "Más datos": se une al concepto para que el clasificador lo vea.
    const masDatos = buscar(/^mas datos$|^observaciones$/);
    return {
        fecha: buscar(/^f(echa)?\.?\s*(operacion|valor|contable)?$|fecha|date/),
        concepto: concepto && masDatos && masDatos !== concepto ? `${concepto}+${masDatos}` : concepto,
        importe: buscar(/^importe|amount|cantidad/),
        cargo: buscar(/cargo|debe|debito|debit/),
        abono: buscar(/abono|haber|credito|credit/)
    };
}

function decodificar(buffer: ArrayBuffer): string {
    const utf8 = new TextDecoder('utf-8').decode(buffer);
    // Muchos bancos españoles exportan en Windows-1252: si UTF-8 produce caracteres inválidos, se reintenta.
    return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buffer) : utf8;
}

function detectarDelimitador(linea: string): string {
    const candidatos = [';', ',', '\t'];
    const cuentas = candidatos.map((d) => partirLinea(linea, d).length);
    const max = Math.max(...cuentas);
    return max > 1 ? candidatos[cuentas.indexOf(max)] : ';';
}

function partirLinea(linea: string, delimitador: string): string[] {
    const campos: string[] = [];
    let actual = '';
    let entreComillas = false;
    for (let i = 0; i < linea.length; i++) {
        const c = linea[i];
        if (c === '"') {
            if (entreComillas && linea[i + 1] === '"') {
                actual += '"';
                i++;
            } else {
                entreComillas = !entreComillas;
            }
        } else if (c === delimitador && !entreComillas) {
            campos.push(actual.trim());
            actual = '';
        } else {
            actual += c;
        }
    }
    campos.push(actual.trim());
    return campos;
}

function normalizar(texto: string): string {
    return texto
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .trim();
}
