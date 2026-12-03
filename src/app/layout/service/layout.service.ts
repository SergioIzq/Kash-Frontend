import { Injectable, effect, signal, computed } from '@angular/core';
import { Subject } from 'rxjs';

export interface layoutConfig {
    preset?: string;
    primary?: string;
    surface?: string | undefined | null;
    darkTheme?: boolean;
    /** El tema sigue al del sistema (claro/oscuro) en lugar de la elección manual. */
    temaAuto?: boolean;
    menuMode?: string;
    hideAmounts?: boolean;
}

export type ModoTema = 'claro' | 'oscuro' | 'auto';

const consultaOscuro = () => (typeof window !== 'undefined' && typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);

interface LayoutState {
    staticMenuDesktopInactive?: boolean;
    overlayMenuActive?: boolean;
    configSidebarVisible?: boolean;
    staticMenuMobileActive?: boolean;
    menuHoverActive?: boolean;
}

interface MenuChangeEvent {
    key: string;
    routeEvent?: boolean;
}

@Injectable({
    providedIn: 'root'
})
export class LayoutService {
    private readonly STORAGE_KEY = 'ahorroland_layout_config';

    _config: layoutConfig = this.loadConfig();

    _state: LayoutState = {
        staticMenuDesktopInactive: false,
        overlayMenuActive: false,
        configSidebarVisible: false,
        staticMenuMobileActive: false,
        menuHoverActive: false
    };

    layoutConfig = signal<layoutConfig>(this._config);

    layoutState = signal<LayoutState>(this._state);

    private configUpdate = new Subject<layoutConfig>();

    private overlayOpen = new Subject<any>();

    private menuSource = new Subject<MenuChangeEvent>();

    private resetSource = new Subject();

    menuSource$ = this.menuSource.asObservable();

    resetSource$ = this.resetSource.asObservable();

    configUpdate$ = this.configUpdate.asObservable();

    overlayOpen$ = this.overlayOpen.asObservable();

    theme = computed(() => (this.layoutConfig()?.darkTheme ? 'light' : 'dark'));

    isSidebarActive = computed(() => this.layoutState().overlayMenuActive || this.layoutState().staticMenuMobileActive);

    isDarkTheme = computed(() => this.layoutConfig().darkTheme);

    modoTema = computed<ModoTema>(() => (this.layoutConfig().temaAuto ? 'auto' : this.layoutConfig().darkTheme ? 'oscuro' : 'claro'));

    isAmountsHidden = computed(() => this.layoutConfig().hideAmounts);

    getPrimary = computed(() => this.layoutConfig().primary);

    getSurface = computed(() => this.layoutConfig().surface);

    isOverlay = computed(() => this.layoutConfig().menuMode === 'overlay');

    transitionComplete = signal<boolean>(false);

    /**
     * Señal reactiva de vista móvil (ancho <= 991px). A diferencia de isMobile(),
     * se actualiza al redimensionar la ventana, por lo que puede usarse en las
     * plantillas para alternar entre tabla (escritorio) y DataView (móvil).
     */
    readonly isMobileView = signal<boolean>(typeof window !== 'undefined' ? window.innerWidth <= 991 : false);

    private initialized = false;

    constructor() {
        // Aplicar el tema guardado inmediatamente al cargar
        if (typeof window !== 'undefined') {
            this.toggleDarkMode(this._config);
            window.addEventListener('resize', () => this.isMobileView.set(window.innerWidth <= 991));
            // En automático, el tema cambia en cuanto lo hace el del sistema (p. ej. al anochecer).
            consultaOscuro()?.addEventListener('change', (e) => {
                if (this.layoutConfig().temaAuto) this.layoutConfig.update((c) => ({ ...c, darkTheme: e.matches }));
            });
        }

        effect(() => {
            const config = this.layoutConfig();
            if (config) {
                this.onConfigUpdate();
                this.saveConfig(config);
            }
        });

        effect(() => {
            const config = this.layoutConfig();

            if (!this.initialized || !config) {
                this.initialized = true;
                return;
            }

            this.handleDarkModeTransition(config);
        });
    }

    private loadConfig(): layoutConfig {
        try {
            if (typeof window !== 'undefined' && localStorage) {
                const savedConfig = localStorage.getItem(this.STORAGE_KEY);
                if (savedConfig) {
                    // Quien ya eligió tema antes de existir "automático" conserva su elección.
                    const config: layoutConfig = { ...this.getDefaultConfig(), temaAuto: false, ...JSON.parse(savedConfig) };
                    return config.temaAuto ? { ...config, darkTheme: !!consultaOscuro()?.matches } : config;
                }
            }
        } catch (error) {
            console.error('Error loading layout config from localStorage:', error);
        }
        return this.getDefaultConfig();
    }

    private saveConfig(config: layoutConfig): void {
        try {
            if (typeof window !== 'undefined' && localStorage) {
                localStorage.setItem(this.STORAGE_KEY, JSON.stringify(config));
            }
        } catch (error) {
            console.error('Error saving layout config to localStorage:', error);
        }
    }

    private getDefaultConfig(): layoutConfig {
        return {
            preset: 'Aura',
            primary: 'emerald',
            surface: null,
            darkTheme: !!consultaOscuro()?.matches,
            temaAuto: true,
            menuMode: 'static',
            hideAmounts: false
        };
    }

    private handleDarkModeTransition(config: layoutConfig): void {
        if ((document as any).startViewTransition) {
            this.startViewTransition(config);
        } else {
            this.toggleDarkMode(config);
            this.onTransitionEnd();
        }
    }

    private startViewTransition(config: layoutConfig): void {
        const transition = (document as any).startViewTransition(() => {
            this.toggleDarkMode(config);
        });

        transition.ready
            .then(() => {
                this.onTransitionEnd();
            })
            .catch(() => {});
    }

    toggleDarkMode(config?: layoutConfig): void {
        const _config = config || this.layoutConfig();
        if (_config.darkTheme) {
            document.documentElement.classList.add('app-dark');
        } else {
            document.documentElement.classList.remove('app-dark');
        }
        this.sincronizarThemeColor(!!_config.darkTheme);
    }

    /**
     * La barra de estado del sistema (Android, y Safari en iOS) toma el color de <meta name="theme-color">:
     * se iguala al fondo de la barra superior para que parezcan una sola pieza, también en modo oscuro.
     */
    private sincronizarThemeColor(oscuro: boolean): void {
        requestAnimationFrame(() => {
            const topbar = document.querySelector('.layout-topbar');
            const fondo = topbar ? getComputedStyle(topbar).backgroundColor : '';
            const color = fondo && fondo !== 'rgba(0, 0, 0, 0)' ? fondo : oscuro ? '#18181b' : '#ffffff';
            document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
                m.content = color;
                m.removeAttribute('media'); // el tema lo elige la app, no la preferencia del sistema
            });
        });
    }

    /** Botón de tema: claro → oscuro → automático (según el sistema) → claro… */
    ciclarTema(): void {
        const siguiente: Record<ModoTema, ModoTema> = { claro: 'oscuro', oscuro: 'auto', auto: 'claro' };
        const modo = siguiente[this.modoTema()];
        this.layoutConfig.update((c) => ({ ...c, temaAuto: modo === 'auto', darkTheme: modo === 'auto' ? !!consultaOscuro()?.matches : modo === 'oscuro' }));
    }

    toggleAmountsVisibility(): void {
        this.layoutConfig.update((cfg) => ({ ...cfg, hideAmounts: !cfg.hideAmounts }));
    }

    private onTransitionEnd() {
        this.transitionComplete.set(true);
        setTimeout(() => {
            this.transitionComplete.set(false);
        });
    }

    onMenuToggle() {
        if (this.isOverlay()) {
            this.layoutState.update((prev) => ({ ...prev, overlayMenuActive: !this.layoutState().overlayMenuActive }));

            if (this.layoutState().overlayMenuActive) {
                this.overlayOpen.next(null);
            }
        }

        if (this.isDesktop()) {
            this.layoutState.update((prev) => ({ ...prev, staticMenuDesktopInactive: !this.layoutState().staticMenuDesktopInactive }));
        } else {
            this.layoutState.update((prev) => ({ ...prev, staticMenuMobileActive: !this.layoutState().staticMenuMobileActive }));

            if (this.layoutState().staticMenuMobileActive) {
                this.overlayOpen.next(null);
            }
        }
    }

    isDesktop() {
        return window.innerWidth > 991;
    }

    isMobile() {
        return !this.isDesktop();
    }

    onConfigUpdate() {
        this._config = { ...this.layoutConfig() };
        this.configUpdate.next(this.layoutConfig());
    }

    onMenuStateChange(event: MenuChangeEvent) {
        this.menuSource.next(event);
    }

    reset() {
        this.resetSource.next(true);
    }
}
