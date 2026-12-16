// backend/src/interfaces/ISondage.ts

import type { IReponse } from "./IReponse.js";

export interface ISondage {
    id: number;
    nom: string;
    date_ouverture: Date;
    date_cloture: Date | null;
    duree_minutes: number | null;
    url: string;
    createur: string;
    est_anonyme: boolean;
    readonly statut: "en_cours" | "termine";

    reponseValide(reponse: IReponse): boolean;
    estOuvert(date?: Date): boolean;
    estValide(): boolean;
}
