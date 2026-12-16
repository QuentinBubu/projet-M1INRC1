export type Format = 'texte' | 'image' | 'video'
export type Brouillon = { titre: string; description: string | null; format: Format; visibilite: 'public' | 'prive'; options: { texte: string; fichier: File | null }[] }
export type Sondage = Omit<Brouillon, 'options'> & { id: number; exemple: boolean; options: { texte: string; media: string | null; votes: number }[] }
