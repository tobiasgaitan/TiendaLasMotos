/**
 * Oráculo de reconciliación del informe cobro-mora-periodo (G1).
 *
 * Uso:
 *   npx tsx scripts/informes-oracle.ts --seed whitelist --expect 0
 *
 * Lee la whitelist cerrada `scripts/fixtures/informes-oracle-whitelist.json`,
 * ejecuta el motor puro sobre cada caso y compara grupos y totales contra los
 * valores esperados calculados a mano. Delta 0 = reconciliación.
 *
 * Solo lectura: no toca Firestore, no escribe archivos.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
    construirInforme,
    type ConsultaInforme,
    type CreditoInforme,
    type GrupoInforme,
} from '../src/app/admin/creditos/informes/motor';

interface PagoFixture {
    id: string;
    fechaRegistro: string;
    valorPagado: number;
    comision: number;
    neto: number;
    activo?: boolean;
}

interface CreditoFixture {
    id: string;
    idCliente?: string;
    fechaInicioCobro?: string | null;
    fechaEntrega?: string | null;
    condiciones: CreditoInforme['condiciones'];
    vehiculo?: CreditoInforme['vehiculo'];
    asignaciones?: CreditoInforme['asignaciones'];
    pagos?: PagoFixture[];
}

interface CasoFixture {
    id: string;
    consulta: ConsultaInforme;
    creditos: CreditoFixture[];
    esperado: {
        grupos: GrupoInforme[];
        totales: Record<string, number>;
    };
}

interface Fixture {
    version: number;
    casos: CasoFixture[];
    pagos_huerfanos?: Array<{ id: string; id_credito: string }>;
}

function argumento(nombre: string): string | undefined {
    const indice = process.argv.indexOf(nombre);
    return indice >= 0 ? process.argv[indice + 1] : undefined;
}

function aCredito(raw: CreditoFixture): CreditoInforme {
    return {
        id: raw.id,
        idCliente: raw.idCliente ?? `cli-${raw.id}`,
        condiciones: raw.condiciones,
        vehiculo: raw.vehiculo ?? { placa: raw.id },
        asignaciones: raw.asignaciones ?? {},
        fechaInicioCobro: raw.fechaInicioCobro ? new Date(raw.fechaInicioCobro) : null,
        fechaEntrega: raw.fechaEntrega ? new Date(raw.fechaEntrega) : null,
        pagos: (raw.pagos ?? []).map((pago) => ({
            id: pago.id,
            fecha_registro: new Date(pago.fechaRegistro),
            valor_pagado_cliente: pago.valorPagado,
            valor_comision: pago.comision,
            valor_neto_empresa: pago.neto,
            activo: pago.activo,
        })),
    };
}

function iguales(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

const seed = argumento('--seed');
const expectativa = Number(argumento('--expect') ?? '0');

if (seed !== 'whitelist') {
    console.error(`[oráculo] --seed no soportado: ${String(seed)}. Use --seed whitelist.`);
    process.exit(2);
}

const ruta = resolve(process.cwd(), 'scripts/fixtures/informes-oracle-whitelist.json');
const fixture = JSON.parse(readFileSync(ruta, 'utf8')) as Fixture;

console.log(`[oráculo] seed=whitelist casos=${fixture.casos.length} expect=${expectativa}`);

let delta = 0;
for (const caso of fixture.casos) {
    const creditos = caso.creditos.map(aCredito);
    const resultado = construirInforme(creditos, caso.consulta);
    const gruposOk = iguales(resultado.grupos, caso.esperado.grupos);
    const totalesOk = iguales(resultado.totales, caso.esperado.totales);
    if (!gruposOk) {
        delta += 1;
        console.error(`FAIL - ${caso.id} (grupos)`);
        console.error(`  esperado: ${JSON.stringify(caso.esperado.grupos)}`);
        console.error(`  obtenido: ${JSON.stringify(resultado.grupos)}`);
    }
    if (!totalesOk) {
        delta += 1;
        console.error(`FAIL - ${caso.id} (totales)`);
        console.error(`  esperado: ${JSON.stringify(caso.esperado.totales)}`);
        console.error(`  obtenido: ${JSON.stringify(resultado.totales)}`);
    }
    if (gruposOk && totalesOk) {
        console.log(
            `ok - ${caso.id} · grupos=${resultado.grupos.length} · ${JSON.stringify(resultado.totales)}`
        );
    }
}

if (fixture.pagos_huerfanos?.length) {
    console.log(
        `[oráculo] pagos huérfanos declarados y excluidos por construcción: ${fixture.pagos_huerfanos
            .map((p) => p.id)
            .join(', ')}`
    );
}

console.log(`[oráculo] DELTA=${delta} EXPECT=${expectativa}`);
if (delta !== expectativa) {
    console.error('[oráculo] RECONCILIACIÓN FALLIDA');
    process.exit(1);
}
console.log('[oráculo] RECONCILIACIÓN ±0 OK');
