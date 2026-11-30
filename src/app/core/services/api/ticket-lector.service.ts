import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { Result } from '@/core/models/common.model';

/** Datos que el backend extrae de la foto de un ticket (Azure Document Intelligence, modelo de recibos). */
export interface TicketLeido {
    importe: number | null;
    /** yyyy-MM-dd */
    fecha: string | null;
    proveedorNombre: string | null;
    /** Proveedor existente del usuario que coincide con el comercio del ticket, si lo hay. */
    proveedorId: string | null;
    confianza: number | null;
    // Clasificación sugerida por el backend a partir de tu histórico con ese proveedor.
    // Solo vienen con id cuando corresponden a registros existentes del usuario; si no, null.
    conceptoId?: string | null;
    conceptoNombre?: string | null;
    categoriaId?: string | null;
    categoriaNombre?: string | null;
    formaPagoId?: string | null;
    formaPagoNombre?: string | null;
    cuentaId?: string | null;
    cuentaNombre?: string | null;
    /** true si la forma de pago sale del texto del ticket (EFECTIVO, TARJETA, BIZUM…); false/ausente si sale del historial. */
    formaPagoDelTicket?: boolean | null;
}

/** Lado máximo de la foto enviada: suficiente para leer un ticket y muy por debajo del límite de 4 MB de Azure. */
const LADO_MAXIMO = 2000;
const CALIDAD_JPEG = 0.85;

@Injectable({ providedIn: 'root' })
export class TicketLectorService {
    private readonly http = inject(HttpClient);
    private readonly apiUrl = `${environment.apiUrl}/tickets/leer`;

    /** Envía el ticket al backend para leerlo. Devuelve el archivo que se ha enviado (reducido si era una foto) para adjuntarlo después. */
    async leer(archivo: File): Promise<{ datos: TicketLeido; archivo: File }> {
        const enviado = await this.reducirFoto(archivo);
        const datos = new FormData();
        datos.append('file', enviado, enviado.name);
        const respuesta = await firstValueFrom(this.http.post<Result<TicketLeido>>(this.apiUrl, datos));
        return { datos: respuesta.value as TicketLeido, archivo: enviado };
    }

    /** Las fotos del móvil pesan 3-10 MB: se reducen a JPEG de 2000 px. Los PDF y las imágenes pequeñas se envían tal cual. */
    private async reducirFoto(archivo: File): Promise<File> {
        if (!archivo.type.startsWith('image/') || archivo.size < 1_500_000) return archivo;
        const url = URL.createObjectURL(archivo);
        try {
            // <img> y no createImageBitmap: el <img> aplica la orientación EXIF del móvil al dibujarlo;
            // createImageBitmap la ignora en algunos navegadores (Safari iOS) y el ticket se guardaba girado.
            const imagen = new Image();
            imagen.src = url;
            await imagen.decode();
            const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.naturalWidth, imagen.naturalHeight));
            const lienzo = document.createElement('canvas');
            lienzo.width = Math.round(imagen.naturalWidth * escala);
            lienzo.height = Math.round(imagen.naturalHeight * escala);
            lienzo.getContext('2d')!.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
            const blob = await new Promise<Blob | null>((resolver) => lienzo.toBlob(resolver, 'image/jpeg', CALIDAD_JPEG));
            if (!blob) return archivo;
            return new File([blob], archivo.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
        } catch {
            // Formato que el navegador no sabe decodificar (p. ej. HEIC en Chrome): se envía el original.
            return archivo;
        } finally {
            URL.revokeObjectURL(url);
        }
    }
}
