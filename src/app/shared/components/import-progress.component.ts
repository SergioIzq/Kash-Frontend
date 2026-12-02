import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, input, signal } from '@angular/core';

/**
 * Estado de carga de las pantallas de importación (extractos de bróker, movimientos del banco…).
 *
 * En lugar de un spinner suelto muestra el archivo que se está leyendo y las fases del proceso.
 * El servidor no informa del avance real, así que las fases avanzan con el tiempo y la última se
 * queda activa hasta que termina la petición (el componente se destruye al cambiar de paso).
 * Ocupa todo el alto disponible y se centra en él, tanto dentro de un drawer como en una página.
 */
@Component({
    selector: 'app-import-progress',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        class: 'kash-import-progress',
        role: 'status',
        'aria-live': 'polite'
    },
    styles: [`
        :host {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 1.75rem;
            width: 100%;
            min-height: 100%;
            padding: 2.5rem 1rem;
            text-align: center;
        }

        :host(.compact) { min-height: 22rem; }

        /* ── Documento que se está leyendo ───────────────────────── */
        .doc {
            position: relative;
            display: grid;
            place-items: center;
            width: 5.5rem;
            height: 5.5rem;
            border-radius: 50%;
            color: var(--primary-color);
            background: color-mix(in srgb, var(--primary-color) 14%, var(--surface-card));
            box-shadow:
                0 0 0 10px color-mix(in srgb, var(--primary-color) 7%, transparent),
                0 0 0 22px color-mix(in srgb, var(--primary-color) 3%, transparent);
        }

        .sheet {
            position: relative;
            width: 2.6rem;
            height: 3.2rem;
            overflow: hidden;
            border-radius: 0.35rem 0.9rem 0.35rem 0.35rem;
            background: var(--surface-card);
            box-shadow: 0 2px 8px rgb(15 23 42 / 12%);
        }

        /* Líneas del documento */
        .sheet::before {
            content: '';
            position: absolute;
            inset: 0.7rem 0.45rem auto;
            height: 1.7rem;
            background: repeating-linear-gradient(
                to bottom,
                color-mix(in srgb, var(--text-color) 22%, transparent) 0 2px,
                transparent 2px 6px
            );
        }

        .sheet .ext {
            position: absolute;
            right: -0.35rem;
            bottom: 0.3rem;
            padding: 0.05rem 0.3rem;
            border-radius: 0.25rem;
            font-size: 0.55rem;
            font-weight: 700;
            letter-spacing: 0.02em;
            color: var(--p-primary-contrast-color);
            background: var(--primary-color);
        }

        /* Barrido de lectura */
        .scan {
            position: absolute;
            inset: 0 0 auto;
            height: 0.9rem;
            background: linear-gradient(
                to bottom,
                transparent,
                color-mix(in srgb, var(--primary-color) 35%, transparent) 70%,
                var(--primary-color)
            );
            opacity: 0;
        }

        @media (prefers-reduced-motion: no-preference) {
            .scan {
                opacity: 1;
                animation: kash-scan 1.6s cubic-bezier(.45, 0, .55, 1) infinite alternate;
            }
        }

        @keyframes kash-scan {
            from { transform: translateY(-0.9rem); }
            to { transform: translateY(3.2rem); }
        }

        /* ── Textos ──────────────────────────────────────────────── */
        .titulo {
            margin: 0;
            font-size: 1.25rem;
            font-weight: 700;
            letter-spacing: -0.01em;
            color: var(--text-color);
        }

        .archivos {
            max-width: 22rem;
            margin: 0.35rem auto 0;
            overflow: hidden;
            font-size: 0.85rem;
            color: var(--text-color-secondary);
            white-space: nowrap;
            text-overflow: ellipsis;
        }

        /* ── Fases ───────────────────────────────────────────────── */
        .fases {
            display: flex;
            flex-direction: column;
            gap: 0.15rem;
            width: min(100%, 19rem);
            margin: 0;
            padding: 0.5rem;
            list-style: none;
            text-align: left;
            border: 1px solid var(--surface-border);
            border-radius: var(--content-border-radius, 0.75rem);
            background: var(--surface-card);
        }

        .fase {
            display: flex;
            align-items: center;
            gap: 0.7rem;
            padding: 0.45rem 0.55rem;
            border-radius: 0.5rem;
            font-size: 0.875rem;
            color: var(--text-color-secondary);
            transition: color var(--kash-motion-fast, 150ms) ease-out, background-color var(--kash-motion-fast, 150ms) ease-out;
        }

        .fase.activa {
            font-weight: 600;
            color: var(--text-color);
            background: color-mix(in srgb, var(--primary-color) 8%, transparent);
        }

        .fase.hecha { color: var(--text-color); }

        .marca {
            flex: 0 0 auto;
            display: grid;
            place-items: center;
            width: 1.15rem;
            height: 1.15rem;
            border-radius: 50%;
        }

        .pendiente .marca { border: 2px solid var(--surface-border); }

        .hecha .marca {
            font-size: 0.6rem;
            color: var(--p-primary-contrast-color);
            background: var(--primary-color);
        }

        .activa .marca {
            border: 2px solid color-mix(in srgb, var(--primary-color) 25%, transparent);
            border-top-color: var(--primary-color);
        }

        @media (prefers-reduced-motion: no-preference) {
            .activa .marca { animation: kash-girar 0.8s linear infinite; }
        }

        @keyframes kash-girar {
            to { transform: rotate(360deg); }
        }

        .nota {
            margin: 0;
            max-width: 20rem;
            font-size: 0.8rem;
            color: var(--text-color-secondary);
        }
    `],
    template: `
        <div class="doc" aria-hidden="true">
            <div class="sheet">
                <span class="scan"></span>
                <span class="ext">{{ extension() }}</span>
            </div>
        </div>

        <div>
            <p class="titulo">{{ titulo() }}</p>
            @if (resumenArchivos()) {
                <p class="archivos" [title]="archivos().join(', ')">{{ resumenArchivos() }}</p>
            }
        </div>

        @if (fases().length > 0) {
            <ol class="fases">
                @for (fase of fases(); track $index) {
                    <li class="fase"
                        [class.hecha]="$index < activa()"
                        [class.activa]="$index === activa()"
                        [class.pendiente]="$index > activa()"
                        [attr.aria-current]="$index === activa() ? 'step' : null">
                        <span class="marca">
                            @if ($index < activa()) { <i class="pi pi-check"></i> }
                        </span>
                        {{ fase }}
                    </li>
                }
            </ol>
        }

        @if (nota()) {
            <p class="nota">{{ nota() }}</p>
        }
    `
})
export class ImportProgressComponent implements OnInit, OnDestroy {
    /** Frase principal: qué está pasando ahora. */
    titulo = input.required<string>();
    /** Nombres de los archivos que se procesan. */
    archivos = input<string[]>([]);
    /** Fases del proceso, en orden. La última queda activa hasta que se destruye el componente. */
    fases = input<string[]>([]);
    /** Texto pequeño bajo las fases. */
    nota = input<string>('');
    /** Milisegundos entre fase y fase. */
    intervalo = input<number>(1400);

    activa = signal(0);
    private timer: ReturnType<typeof setInterval> | null = null;

    extension = computed(() => {
        const nombres = this.archivos();
        if (nombres.length === 0) return 'CSV';
        const exts = new Set(nombres.map((n) => (n.split('.').pop() ?? '').toUpperCase()));
        if (exts.size > 1) return `×${nombres.length}`;
        const ext = [...exts][0];
        return ext === 'XLSX' || ext === 'XLS' ? 'XLS' : ext.slice(0, 4) || 'CSV';
    });

    resumenArchivos = computed(() => {
        const nombres = this.archivos();
        if (nombres.length === 0) return '';
        if (nombres.length === 1) return nombres[0];
        return `${nombres[0]} y ${nombres.length - 1} más`;
    });

    ngOnInit(): void {
        this.timer = setInterval(() => {
            const ultima = this.fases().length - 1;
            if (this.activa() < ultima) {
                this.activa.update((i) => i + 1);
            } else if (this.timer) {
                clearInterval(this.timer);
                this.timer = null;
            }
        }, this.intervalo());
    }

    ngOnDestroy(): void {
        if (this.timer) clearInterval(this.timer);
    }
}
