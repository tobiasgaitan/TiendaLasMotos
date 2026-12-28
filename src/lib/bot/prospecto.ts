/**
 * Resolución pura del teléfono de un prospecto.
 *
 * El docId de `prospectos` es el celular normalizado (57 + 10 dígitos) que fija
 * el bulk import, así que documentos legacy sin `celular` se resuelven con su
 * docId. La semántica `??` es deliberada: `null`/`undefined` caen al docId, pero
 * una cadena vacía no se sustituye (el schema telefónico la rechaza).
 */

export interface ProspectoConTelefono {
    id: string;
    celular?: string | number | null;
}

export function telefonoDeProspecto(prospecto: ProspectoConTelefono): string | number {
    return prospecto.celular ?? prospecto.id;
}
