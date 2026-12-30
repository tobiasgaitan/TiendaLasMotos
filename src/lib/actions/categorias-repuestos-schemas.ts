import { z } from 'zod';
import {
    CATEGORIA_DESCRIPCION_MAX,
    CATEGORIA_NOMBRE_MAX,
    CATEGORIA_ORDEN_DEFAULT,
    CATEGORIA_ORDEN_MAX,
    claveCategoria,
    normalizarNombreCategoria,
} from '@/lib/inventario/categorias';

/**
 * WEB-INV-053 — Contrato de entrada del CRUD de categorías canónicas.
 *
 * Este archivo NO lleva 'use server' y no importa SDKs. La edición solo acepta
 * descripción, orden y estado activo; el nombre se cambia con el schema y la
 * acción de rename, que conservan la clave documental.
 */

const nombreCategoriaSchema = z
    .string()
    .trim()
    .min(1, 'El nombre es obligatorio.')
    .max(CATEGORIA_NOMBRE_MAX)
    .transform(normalizarNombreCategoria)
    .refine((nombre) => claveCategoria(nombre).length > 0, {
        message: 'La categoría debe contener letras o números.',
    });

const descripcionCategoriaSchema = z
    .string()
    .trim()
    .max(CATEGORIA_DESCRIPCION_MAX);

const ordenCategoriaSchema = z.coerce
    .number()
    .int()
    .min(0)
    .max(CATEGORIA_ORDEN_MAX);

export const crearCategoriaRepuestoSchema = z
    .object({
        nombre: nombreCategoriaSchema,
        descripcion: descripcionCategoriaSchema.optional().default(''),
        orden: ordenCategoriaSchema
            .optional()
            .default(CATEGORIA_ORDEN_DEFAULT),
    })
    .strict();

export const cambiosCategoriaRepuestoSchema = z
    .object({
        descripcion: descripcionCategoriaSchema.optional(),
        orden: ordenCategoriaSchema.optional(),
        activo: z.boolean().optional(),
    })
    .strict()
    .refine((cambios) => Object.keys(cambios).length > 0, {
        message: 'Debes enviar al menos un campo para editar.',
    });

export const editarCategoriaRepuestoSchema = z
    .object({
        clave: z.string().trim().min(1).max(CATEGORIA_NOMBRE_MAX),
        nombre: nombreCategoriaSchema,
        cambios: cambiosCategoriaRepuestoSchema,
    })
    .strict();

export const eliminarCategoriaRepuestoSchema = z
    .object({
        clave: z.string().trim().min(1).max(CATEGORIA_NOMBRE_MAX),
        nombre: nombreCategoriaSchema,
    })
    .strict();

/**
 * WEB-INV-053 — Tope de documentos referenciados que un rename migra en una
 * sola transacción.
 *
 * Firestore admite 500 operaciones por transacción. El rename consume 3
 * operaciones fijas (update de `categorias_repuestos`, asiento de categorías y
 * asiento consolidado de inventario), así que `N` documentos referenciados
 * consumen `N + 3`. Se dejan 7 operaciones de margen:
 * 500 − 3 − 7 = 490.
 */
export const RENOMBRE_LIMITE_REFERENCIAS = 490;

export const renombrarCategoriaRepuestoSchema = z
    .object({
        clave: z.string().trim().min(1).max(CATEGORIA_NOMBRE_MAX),
        nombre: nombreCategoriaSchema,
        nuevoNombre: nombreCategoriaSchema,
    })
    .strict();

export const listarCategoriasRepuestosSchema = z
    .object({
        incluirArchivadas: z.boolean().optional().default(true),
    })
    .strict();

export type CrearCategoriaRepuestoInput = z.infer<
    typeof crearCategoriaRepuestoSchema
>;
export type EditarCategoriaRepuestoInput = z.infer<
    typeof editarCategoriaRepuestoSchema
>;
export type EliminarCategoriaRepuestoInput = z.infer<
    typeof eliminarCategoriaRepuestoSchema
>;
export type RenombrarCategoriaRepuestoInput = z.infer<
    typeof renombrarCategoriaRepuestoSchema
>;
export type ListarCategoriasRepuestosInput = z.infer<
    typeof listarCategoriasRepuestosSchema
>;
