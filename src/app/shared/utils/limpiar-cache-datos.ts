/**
 * Borra las respuestas de la API que el service worker guarda para funcionar sin conexión (dataGroups de
 * ngsw-config.json). Se llama al cerrar sesión para que los datos de un usuario no queden en el dispositivo.
 * Las cachés de Angular se llaman `ngsw:<scope>:<versión>:data:<grupo>:cache`; la app (JS, CSS, fuentes) no se toca.
 */
export async function limpiarCacheDatos(): Promise<void> {
    if (typeof caches === 'undefined') return;
    try {
        const nombres = await caches.keys();
        await Promise.all(nombres.filter((n) => n.startsWith('ngsw:') && n.includes(':data:')).map((n) => caches.delete(n)));
    } catch {
        // Sin permisos de almacenamiento (modo privado): no hay nada que limpiar.
    }
}
