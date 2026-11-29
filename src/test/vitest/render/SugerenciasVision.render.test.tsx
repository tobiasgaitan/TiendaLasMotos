import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SugerenciasVision from '@/components/inventario/SugerenciasVision';
import type {
    MatchingVisualResult,
    RepuestoCandidato,
    SugerenciaReferenciaResult,
    VisionConteoData,
    VisionConteoMotivo,
} from '@/types/inventario';

const PROPS_BASE = {
    sugerencias: [],
    etiquetas: [],
    unidades: [],
    analizando: false,
    error: null,
    analizandoMultimodal: false,
    errorMultimodal: null,
    onUsarCantidad: vi.fn(),
    onReintentar: vi.fn(),
    onReintentarMultimodal: vi.fn(),
};

function conteo(
    overrides: Partial<VisionConteoData> = {}
): VisionConteoData {
    return {
        cantidad_sugerida_multimodal: 7,
        justificacion_multimodal: 'Siete unidades visibles.',
        confidence_multimodal: 0.82,
        puede_contar: true,
        motivo_no_conteo: null,
        saturada: false,
        ...overrides,
    };
}

const GUIA_POR_MOTIVO: Record<
    VisionConteoMotivo,
    { causa: string; accion: string; recuperable: boolean }
> = {
    imagen_saturada: {
        causa: 'La imagen está saturada o sobreexpuesta.',
        accion: 'Toma otra foto evitando luz directa sobre el repuesto.',
        recuperable: true,
    },
    unidades_superpuestas: {
        causa: 'Hay varias unidades superpuestas que no se distinguen.',
        accion: 'Separa las unidades y toma otra foto.',
        recuperable: true,
    },
    iluminacion_deficiente: {
        causa: 'La iluminación de la foto es insuficiente.',
        accion: 'Toma otra foto con mejor iluminación.',
        recuperable: true,
    },
    angulo_no_adecuado: {
        causa: 'El ángulo de la foto no permite ver todas las unidades.',
        accion: 'Toma otra foto desde un ángulo más cenital.',
        recuperable: true,
    },
    imagen_borrosa: {
        causa: 'La imagen está borrosa.',
        accion: 'Toma otra foto enfocando mejor el repuesto.',
        recuperable: true,
    },
    objeto_no_visible: {
        causa: 'El repuesto principal no se ve con claridad.',
        accion: 'Asegúrate de que el repuesto sea visible en la foto.',
        recuperable: true,
    },
    confianza_baja: {
        causa: 'El modelo no pudo contar con confianza suficiente.',
        accion: 'Cuenta manualmente o toma otra foto más clara.',
        recuperable: true,
    },
    otro: {
        causa: 'El modelo no pudo contar las unidades con confianza suficiente.',
        accion: 'Cuenta manualmente.',
        recuperable: false,
    },
};

describe('SugerenciasVision — conteo multimodal', () => {
    it('no autocompleta al renderizar y exige clic explícito', () => {
        const onUsarCantidadMultimodal = vi.fn();
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={onUsarCantidadMultimodal}
            />
        );

        expect(onUsarCantidadMultimodal).not.toHaveBeenCalled();
        const boton = screen.getByRole('button', {
            name: /Usar cantidad sugerida/i,
        });
        expect(boton).toBeEnabled();

        fireEvent.click(boton);
        expect(onUsarCantidadMultimodal).toHaveBeenCalledWith(7);
    });

    it('deshabilita el autocompletado con confianza baja y muestra alerta', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo({
                    cantidad_sugerida_multimodal: 5,
                    confidence_multimodal: 0.4,
                    puede_contar: false,
                    motivo_no_conteo: 'confianza_baja',
                })}
                onUsarCantidadMultimodal={vi.fn()}
            />
        );

        expect(
            screen.getByRole('button', { name: /Usar cantidad sugerida/i })
        ).toBeDisabled();
        expect(
            screen.getByText(/no pudo contar con confianza suficiente/i)
        ).toBeInTheDocument();
        expect(screen.getByText(/5 unidades/i)).toBeInTheDocument();
    });

    it('deshabilita el autocompletado y oculta la cantidad si la imagen está saturada', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo({
                    cantidad_sugerida_multimodal: null,
                    confidence_multimodal: 0.9,
                    puede_contar: false,
                    motivo_no_conteo: 'imagen_saturada',
                    saturada: true,
                })}
                onUsarCantidadMultimodal={vi.fn()}
            />
        );

        expect(
            screen.getByRole('button', { name: /Usar cantidad sugerida/i })
        ).toBeDisabled();
        expect(
            screen.getByText(/La imagen está saturada/i)
        ).toBeInTheDocument();
        expect(screen.queryByText(/\d+ unidades/i)).not.toBeInTheDocument();
    });

    it.each(
        (Object.keys(GUIA_POR_MOTIVO) as VisionConteoMotivo[]).map(
            (motivo) => [motivo, GUIA_POR_MOTIVO[motivo]] as const
        )
    )('muestra causa y acción propias para el motivo %s', (motivo, guia) => {
        const onUsarCantidadMultimodal = vi.fn();
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo({
                    cantidad_sugerida_multimodal: 4,
                    confidence_multimodal: 0.5,
                    puede_contar: false,
                    motivo_no_conteo: motivo,
                    justificacion_multimodal: 'Detalle del modelo.',
                })}
                onUsarCantidadMultimodal={onUsarCantidadMultimodal}
            />
        );

        expect(screen.getByText(guia.causa)).toBeInTheDocument();
        expect(screen.getByText(guia.accion)).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Usar cantidad sugerida/i })
        ).toBeDisabled();
        expect(onUsarCantidadMultimodal).not.toHaveBeenCalled();
    });

    it.each(
        (Object.keys(GUIA_POR_MOTIVO) as VisionConteoMotivo[]).map(
            (motivo) => [motivo, GUIA_POR_MOTIVO[motivo]] as const
        )
    )(
        'sugiere «Repetir foto» solo para motivos recuperables (%s)',
        (motivo, guia) => {
            render(
                <SugerenciasVision
                    {...PROPS_BASE}
                    conteoMultimodal={conteo({
                        cantidad_sugerida_multimodal: 4,
                        confidence_multimodal: 0.5,
                        puede_contar: false,
                        motivo_no_conteo: motivo,
                    })}
                    onUsarCantidadMultimodal={vi.fn()}
                />
            );

            const hint = screen.queryByText(
                /Puedes usar «Repetir foto» en el paso 1\./
            );
            if (guia.recuperable) {
                expect(hint).toBeInTheDocument();
            } else {
                expect(hint).not.toBeInTheDocument();
            }
        }
    );

    it('usa el copy de "otro" cuando el motivo persistido es null', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo({
                    cantidad_sugerida_multimodal: null,
                    confidence_multimodal: null,
                    puede_contar: false,
                    motivo_no_conteo: null,
                })}
                onUsarCantidadMultimodal={vi.fn()}
            />
        );

        expect(
            screen.getByText(
                GUIA_POR_MOTIVO.otro.causa
            )
        ).toBeInTheDocument();
        expect(
            screen.getByText(GUIA_POR_MOTIVO.otro.accion)
        ).toBeInTheDocument();
    });

    it('prioriza la guía de saturación sobre el motivo persistido', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo({
                    cantidad_sugerida_multimodal: null,
                    confidence_multimodal: 0.9,
                    puede_contar: false,
                    motivo_no_conteo: 'confianza_baja',
                    saturada: true,
                })}
                onUsarCantidadMultimodal={vi.fn()}
            />
        );

        expect(
            screen.getByText(GUIA_POR_MOTIVO.imagen_saturada.causa)
        ).toBeInTheDocument();
        expect(
            screen.getByText(GUIA_POR_MOTIVO.imagen_saturada.accion)
        ).toBeInTheDocument();
        expect(
            screen.queryByText(GUIA_POR_MOTIVO.confianza_baja.causa)
        ).not.toBeInTheDocument();
    });

    it('muestra la justificación dentro de un <details> cerrado en alerta', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo({
                    cantidad_sugerida_multimodal: 4,
                    confidence_multimodal: 0.5,
                    puede_contar: false,
                    motivo_no_conteo: 'confianza_baja',
                    justificacion_multimodal: 'Hay sombras sobre dos unidades.',
                })}
                onUsarCantidadMultimodal={vi.fn()}
            />
        );

        const resumen = screen.getByText('Ver detalle del modelo');
        const details = resumen.closest('details');
        expect(details).not.toBeNull();
        expect(details).not.toHaveAttribute('open');
        expect(
            screen.getByText('Hay sombras sobre dos unidades.')
        ).toBeInTheDocument();
    });

    it('mantiene la justificación visible y sin recomendaciones en ruta feliz', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo({
                    justificacion_multimodal: 'Siete unidades visibles.',
                })}
                onUsarCantidadMultimodal={vi.fn()}
            />
        );

        expect(
            screen.getByText('Siete unidades visibles.')
        ).toBeInTheDocument();
        expect(
            screen.queryByText('Ver detalle del modelo')
        ).not.toBeInTheDocument();
        expect(
            screen.queryByText(/Puedes usar «Repetir foto»/)
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Usar cantidad sugerida/i })
        ).toBeEnabled();
    });
});

describe('SugerenciasVision — matching visual', () => {
    function matching(
        overrides: Partial<MatchingVisualResult> = {}
    ): MatchingVisualResult {
        const mejor = {
            documento_id: 'BRK-001',
            referencia: 'BRK-001',
            estado: 'coincide' as const,
            coincide: true,
            confianza: 0.87,
            justificacion: 'Misma carcasa.',
            latencia_ms: 120,
        };
        return {
            success: true,
            disponible: true,
            modelo: 'z-ai/glm-5.3-flash',
            mejor,
            pares: [mejor],
            latencia_ms: 120,
            ...overrides,
        };
    }

    it('dispara el matching solo por clic humano', () => {
        const onVerificarMatching = vi.fn();
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                puedeVerificarMatching
                onVerificarMatching={onVerificarMatching}
            />
        );

        expect(onVerificarMatching).not.toHaveBeenCalled();
        fireEvent.click(
            screen.getByRole('button', {
                name: /Verificar coincidencia visual/i,
            })
        );
        expect(onVerificarMatching).toHaveBeenCalledTimes(1);
    });

    it('muestra la mejor coincidencia sin autoseleccionar', () => {
        const onUsarCantidadMultimodal = vi.fn();
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={onUsarCantidadMultimodal}
                puedeVerificarMatching
                onVerificarMatching={vi.fn()}
                matchingVisual={matching()}
            />
        );

        expect(
            screen.getByText(/La IA sugiere BRK-001 \(87%\)/i)
        ).toBeInTheDocument();
        expect(
            screen.getByText(/Sugerencia no vinculante/i)
        ).toBeInTheDocument();
        expect(onUsarCantidadMultimodal).not.toHaveBeenCalled();
    });

    it('advierte confianza baja sin bloquear', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                puedeVerificarMatching
                onVerificarMatching={vi.fn()}
                matchingVisual={matching({
                    mejor: {
                        documento_id: 'BRK-001',
                        referencia: 'BRK-001',
                        estado: 'coincide',
                        coincide: true,
                        confianza: 0.45,
                        justificacion: '',
                        latencia_ms: 100,
                    },
                })}
            />
        );

        expect(
            screen.getByText(/Confianza baja/i)
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Usar cantidad sugerida/i })
        ).toBeEnabled();
    });

    it('muestra fallback cuando no hay coincidencia', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                puedeVerificarMatching
                onVerificarMatching={vi.fn()}
                matchingVisual={matching({
                    disponible: false,
                    mejor: null,
                    pares: [],
                })}
            />
        );

        expect(
            screen.getByText(/Ninguna de las fichas candidatas coincide/i)
        ).toBeInTheDocument();
    });

    it('muestra error de matching sin romper el conteo', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                puedeVerificarMatching
                onVerificarMatching={vi.fn()}
                errorMatching="Matching visual no disponible."
            />
        );

        expect(
            screen.getByText('Matching visual no disponible.')
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Usar cantidad sugerida/i })
        ).toBeEnabled();
    });
});

describe('SugerenciasVision — sugerencia proactiva por foto', () => {
    function candidato(
        referencia: string,
        categoria = 'REPUESTOS'
    ): RepuestoCandidato {
        return {
            documento_id: `doc-${referencia}`,
            referencia,
            referencias_alternativas: [],
            descripcion: `Repuesto ${referencia}`,
            fabricante: 'BOSCH',
            categoria,
            aplica_a: [],
            stock: 2,
            score: 0,
            coincidencias: [],
        };
    }

    function sugerencia(
        referencia: string,
        confianza: number,
        categoria = 'REPUESTOS'
    ) {
        return {
            par: {
                documento_id: `doc-${referencia}`,
                referencia,
                estado: 'coincide' as const,
                coincide: true,
                confianza,
                justificacion: 'Misma pieza.',
                latencia_ms: 120,
            },
            candidato: candidato(referencia, categoria),
        };
    }

    function resultado(
        overrides: Partial<SugerenciaReferenciaResult> = {}
    ): SugerenciaReferenciaResult {
        return {
            success: true,
            disponible: true,
            categoria: 'REPUESTOS',
            categoria_override: null,
            categoria_confianza: 1,
            categoria_evidencia: ['Tire'],
            categorias_consulta: [
                'REPUESTOS',
                'LOS ORIGINALES',
                'GENERICOS',
            ],
            categorias_disponibles: [
                'REPUESTOS',
                'LOS ORIGINALES',
                'ACCESORIOS',
                'LUBRICANTES',
                'GENERICOS',
                'LINEA DE CUIDADO',
            ],
            modelo: 'z-ai/glm-5.3-flash',
            sugerencias: [
                sugerencia('REF-001', 0.9),
                sugerencia('REF-002', 0.8),
                sugerencia('REF-003', 0.7),
            ],
            mejor: sugerencia('REF-001', 0.9),
            pares_evaluados: 10,
            latencia_ms: 1_200,
            ...overrides,
        };
    }

    it('muestra un estado de carga accesible mientras busca', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                analizandoSugerencia
                onSeleccionarSugerencia={vi.fn()}
            />
        );

        expect(screen.getByRole('status')).toHaveTextContent(
            /Buscando coincidencias en el catálogo/i
        );
        expect(
            screen.queryByRole('button', { name: /^Seleccionar$/i })
        ).not.toBeInTheDocument();
    });

    it('muestra categoría, familia y top-3 sin autoseleccionar', () => {
        const onSeleccionarSugerencia = vi.fn();
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultado()}
                onSeleccionarSugerencia={onSeleccionarSugerencia}
            />
        );

        expect(onSeleccionarSugerencia).not.toHaveBeenCalled();
        expect(
            screen.getByText(/Categoría detectada:/)
        ).toBeInTheDocument();
        expect(
            screen.getByText(/También se buscó en/i)
        ).toBeInTheDocument();
        expect(
            screen.getByText(/LOS ORIGINALES y GENERICOS/)
        ).toBeInTheDocument();
        expect(screen.getByText('REF-001')).toBeInTheDocument();
        expect(screen.getByText('REF-002')).toBeInTheDocument();
        expect(screen.getByText('REF-003')).toBeInTheDocument();
        expect(screen.getAllByText(/Categoría: REPUESTOS/)).toHaveLength(3);
        expect(
            screen.getByText(/Sugerencia no vinculante/i)
        ).toBeInTheDocument();
        expect(
            screen.queryByText(/No pudimos determinar la categoría/i)
        ).not.toBeInTheDocument();
    });

    it('solo selecciona con clic humano', () => {
        const onSeleccionarSugerencia = vi.fn();
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultado()}
                onSeleccionarSugerencia={onSeleccionarSugerencia}
            />
        );

        const botones = screen.getAllByRole('button', {
            name: /^Seleccionar$/i,
        });
        expect(botones).toHaveLength(3);
        fireEvent.click(botones[0]);
        expect(onSeleccionarSugerencia).toHaveBeenCalledTimes(1);
        expect(onSeleccionarSugerencia).toHaveBeenCalledWith(
            expect.objectContaining({ referencia: 'REF-001' })
        );
    });

    it('marca la referencia confirmada como seleccionada', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultado()}
                referenciaConfirmada="REF-002"
                onSeleccionarSugerencia={vi.fn()}
            />
        );

        const seleccionada = screen.getByRole('button', {
            name: /Seleccionada/i,
        });
        expect(seleccionada).toHaveAttribute('aria-pressed', 'true');
        expect(seleccionada).toHaveTextContent('Seleccionada');
    });

    it('advierte confianza baja sin bloquear la selección', () => {
        const onSeleccionarSugerencia = vi.fn();
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultado({
                    sugerencias: [sugerencia('REF-001', 0.45)],
                    mejor: sugerencia('REF-001', 0.45),
                })}
                onSeleccionarSugerencia={onSeleccionarSugerencia}
            />
        );

        expect(screen.getByText(/Confianza baja:/i)).toBeInTheDocument();
        const boton = screen.getByRole('button', {
            name: /^Seleccionar$/i,
        });
        expect(boton).toBeEnabled();
        expect(boton).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(boton);
        expect(onSeleccionarSugerencia).toHaveBeenCalledTimes(1);
    });

    it('muestra el fallback de timeout y permite reintentar', () => {
        const onReintentarSugerencia = vi.fn();
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultado({
                    disponible: false,
                    motivo: 'timeout',
                    sugerencias: [],
                    mejor: null,
                    message:
                        'La comparación visual tardó demasiado. Elige la referencia manualmente o reintenta.',
                })}
                onReintentarSugerencia={onReintentarSugerencia}
            />
        );

        expect(
            screen.getByText(/tardó demasiado/i)
        ).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: /Reintentar/i })
        );
        expect(onReintentarSugerencia).toHaveBeenCalledTimes(1);
    });

    it('muestra el error de sugerencia sin romper el conteo', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                errorSugerencia="No se pudieron sugerir referencias."
            />
        );

        expect(
            screen.getByText('No se pudieron sugerir referencias.')
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Usar cantidad sugerida/i })
        ).toBeEnabled();
    });

    it.each([
        [
            'categoria_baja_confianza',
            'No pudimos determinar la categoría con confianza suficiente. Elige la referencia manualmente o repite la foto.',
        ],
        [
            'sin_candidatos',
            'No encontramos candidatos en esta categoría. Elige la referencia manualmente.',
        ],
        [
            'sin_referencias',
            'No hay fichas con imagen de referencia en esta categoría. Elige la referencia manualmente.',
        ],
        [
            'no_configurado',
            'La sugerencia visual no está configurada. Elige la referencia manualmente.',
        ],
        [
            'error',
            'No se pudieron sugerir referencias. Elige la referencia manualmente.',
        ],
    ] as const)(
        'muestra el fallback %s con el copy aprobado',
        (motivo, mensaje) => {
            render(
                <SugerenciasVision
                    {...PROPS_BASE}
                    conteoMultimodal={conteo()}
                    onUsarCantidadMultimodal={vi.fn()}
                    sugerenciaReferencia={resultado({
                        disponible: false,
                        motivo,
                        categoria:
                            motivo === 'categoria_baja_confianza'
                                ? null
                                : 'REPUESTOS',
                        sugerencias: [],
                        mejor: null,
                        message: mensaje,
                    })}
                />
            );

            expect(screen.getByText(mensaje)).toBeInTheDocument();
            expect(
                screen.getByText(/Sugerencia no vinculante/i)
            ).toBeInTheDocument();
        }
    );

    it('muestra el fallback de sin coincidencias con disponible=true', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultado({
                    disponible: true,
                    sugerencias: [],
                    mejor: null,
                    message:
                        'Ninguna ficha candidata coincide con la foto. Elige la referencia manualmente.',
                })}
                onReintentarSugerencia={vi.fn()}
            />
        );

        expect(
            screen.getByText(/Ninguna ficha candidata coincide/i)
        ).toBeInTheDocument();
    });

    it('conserva el bloque manual de coincidencia visual', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                puedeVerificarMatching
                onVerificarMatching={vi.fn()}
                sugerenciaReferencia={resultado()}
                onSeleccionarSugerencia={vi.fn()}
            />
        );

        expect(screen.getByText(/Coincidencia visual \(IA\)/i)).toBeInTheDocument();
        expect(
            screen.getByRole('button', {
                name: /Verificar coincidencia visual/i,
            })
        ).toBeInTheDocument();
        expect(
            screen.getByText(/Referencias sugeridas por foto/i)
        ).toBeInTheDocument();
    });
});

function resultadoProactivo(
    overrides: Partial<SugerenciaReferenciaResult> = {}
): SugerenciaReferenciaResult {
    return {
        success: true,
        disponible: true,
        categoria: 'REPUESTOS',
        categoria_override: null,
        categoria_confianza: 1,
        categoria_evidencia: [],
        categorias_consulta: [
            'REPUESTOS',
            'LOS ORIGINALES',
            'GENERICOS',
        ],
        categorias_disponibles: [
            'REPUESTOS',
            'LOS ORIGINALES',
            'ACCESORIOS',
            'LUBRICANTES',
            'GENERICOS',
            'LINEA DE CUIDADO',
        ],
        modelo: 'z-ai/glm-5.3-flash',
        sugerencias: [],
        mejor: null,
        pares_evaluados: 0,
        latencia_ms: 100,
        ...overrides,
    };
}

describe('SugerenciasVision — corrección de categoría', () => {
    it('muestra las seis categorías activas y la detectada seleccionada', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultadoProactivo()}
                onCambiarCategoriaSugerencia={vi.fn()}
            />
        );

        const selector = screen.getByLabelText(
            /Corregir categoría/i
        ) as HTMLSelectElement;
        expect(selector.value).toBe('REPUESTOS');
        expect(
            screen
                .getAllByRole('option')
                .map((opcion) => opcion.textContent)
        ).toEqual([
            'Selecciona una categoría…',
            'REPUESTOS',
            'LOS ORIGINALES',
            'ACCESORIOS',
            'LUBRICANTES',
            'GENERICOS',
            'LINEA DE CUIDADO',
        ]);
    });

    it('solo re-dispara al cambiar la categoría manualmente', () => {
        const onCambiarCategoriaSugerencia = vi.fn();
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultadoProactivo()}
                onCambiarCategoriaSugerencia={
                    onCambiarCategoriaSugerencia
                }
            />
        );

        expect(onCambiarCategoriaSugerencia).not.toHaveBeenCalled();
        fireEvent.change(
            screen.getByLabelText(/Corregir categoría/i),
            { target: { value: 'ACCESORIOS' } }
        );
        expect(onCambiarCategoriaSugerencia).toHaveBeenCalledWith(
            'ACCESORIOS'
        );
    });

    it('muestra la categoría corregida y su nota', () => {
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultadoProactivo({
                    categoria_override: 'LOS ORIGINALES',
                })}
                onCambiarCategoriaSugerencia={vi.fn()}
            />
        );

        const selector = screen.getByLabelText(
            /Corregir categoría/i
        ) as HTMLSelectElement;
        expect(selector.value).toBe('LOS ORIGINALES');
        expect(
            screen.getByText(/Usando categoría corregida: LOS ORIGINALES/i)
        ).toBeInTheDocument();
    });

    it('muestra el selector también en el fallback de categoría baja', () => {
        const onCambiarCategoriaSugerencia = vi.fn();
        render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultadoProactivo({
                    disponible: false,
                    motivo: 'categoria_baja_confianza',
                    categoria: null,
                    sugerencias: [],
                    mejor: null,
                    message:
                        'No pudimos determinar la categoría con confianza suficiente. Elige la referencia manualmente o repite la foto.',
                })}
                onCambiarCategoriaSugerencia={
                    onCambiarCategoriaSugerencia
                }
            />
        );

        const selector = screen.getByLabelText(
            /Corregir categoría/i
        ) as HTMLSelectElement;
        expect(selector.value).toBe('');
        fireEvent.change(selector, {
            target: { value: 'REPUESTOS' },
        });
        expect(onCambiarCategoriaSugerencia).toHaveBeenCalledWith(
            'REPUESTOS'
        );
    });

    it('deshabilita el selector al analizar o guardar', () => {
        const { rerender } = render(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultadoProactivo()}
                analizandoSugerencia
                onCambiarCategoriaSugerencia={vi.fn()}
            />
        );

        expect(
            screen.getByLabelText(/Corregir categoría/i)
        ).toBeDisabled();

        rerender(
            <SugerenciasVision
                {...PROPS_BASE}
                conteoMultimodal={conteo()}
                onUsarCantidadMultimodal={vi.fn()}
                sugerenciaReferencia={resultadoProactivo()}
                seleccionDeshabilitada
                onCambiarCategoriaSugerencia={vi.fn()}
            />
        );

        expect(
            screen.getByLabelText(/Corregir categoría/i)
        ).toBeDisabled();
    });
});
