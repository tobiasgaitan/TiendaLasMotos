// Fecha local: en UTC-5 toISOString() corre el día después de las 19:00.
export function hoyLocalISO(d: Date = new Date()): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

// Regla del dueño (27-dic-2026): price es lista y precio es contado-con-bono.
// precio = price - bonusAmount si el bono está vigente (bonusEndDate >= hoy, inclusive); si no, precio = price.
export function calcularPrecioConBono(
    price: number,
    bonusAmount: number,
    bonusEndDate: string,
    hoy: string = hoyLocalISO()
): number {
    if (bonusAmount > 0 && bonusEndDate && bonusEndDate >= hoy) {
        return price - bonusAmount;
    }
    return price;
}
