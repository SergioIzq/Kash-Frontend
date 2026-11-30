import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { environment } from '../../../environments/environment';

const SITE_NAME = 'Kash';
const DEFAULT_TITLE = 'Kash · Gestor de finanzas personales';
const DEFAULT_DESCRIPTION =
    'Kash es un gestor de finanzas personales: registra gastos e ingresos, organiza tus cuentas, programa pagos recurrentes y analiza tus finanzas con informes.';

/**
 * Datos SEO opcionales que se pueden declarar en `data` de cualquier ruta:
 *  - `description`: meta description de la página.
 *  - `noindex`: `true` para que los buscadores no la indexen.
 * Se hereda el valor de la ruta más profunda que lo defina.
 */
export interface SeoRouteData {
    description?: string;
    noindex?: boolean;
}

/**
 * Actualiza en cada navegación el <title>, la meta description, robots,
 * canonical y las etiquetas Open Graph / Twitter según la ruta activa.
 */
@Injectable({ providedIn: 'root' })
export class SeoTitleStrategy extends TitleStrategy {
    private readonly title = inject(Title);
    private readonly meta = inject(Meta);
    private readonly document = inject(DOCUMENT);

    override updateTitle(snapshot: RouterStateSnapshot): void {
        const routeTitle = this.buildTitle(snapshot);
        const fullTitle = routeTitle ? `${routeTitle} · ${SITE_NAME}` : DEFAULT_TITLE;
        const { description = DEFAULT_DESCRIPTION, noindex = false } = this.collectSeoData(snapshot.root);
        const path = snapshot.url.split(/[?#]/)[0];
        const url = `${environment.siteUrl}${path === '/' ? '/' : path}`;

        this.title.setTitle(fullTitle);
        this.meta.updateTag({ name: 'description', content: description });
        this.meta.updateTag({ name: 'robots', content: noindex ? 'noindex, nofollow' : 'index, follow' });
        this.meta.updateTag({ property: 'og:title', content: fullTitle });
        this.meta.updateTag({ property: 'og:description', content: description });
        this.meta.updateTag({ property: 'og:url', content: url });
        this.meta.updateTag({ name: 'twitter:title', content: fullTitle });
        this.meta.updateTag({ name: 'twitter:description', content: description });
        this.setCanonical(url);
    }

    private collectSeoData(route: ActivatedRouteSnapshot): SeoRouteData {
        const seo: SeoRouteData = {};
        let current: ActivatedRouteSnapshot | null = route;
        while (current) {
            const data = current.data as SeoRouteData;
            if (data.description !== undefined) seo.description = data.description;
            if (data.noindex !== undefined) seo.noindex = data.noindex;
            current = current.firstChild;
        }
        return seo;
    }

    private setCanonical(url: string): void {
        let link = this.document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        if (!link) {
            link = this.document.createElement('link');
            link.setAttribute('rel', 'canonical');
            this.document.head.appendChild(link);
        }
        link.setAttribute('href', url);
    }
}
