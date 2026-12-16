<script setup lang="ts">
import { ref } from 'vue'

type Format = 'texte' | 'image' | 'video'
type Option = { id: number; texte: string; fichier: File | null }
let prochainId = 0

const nouvelleOption = (): Option => ({ id: ++prochainId, texte: '', fichier: null })
const titre = ref('')
const descriptionActive = ref(true)
const description = ref('')
const descriptionRequise = ref(false)
const format = ref<Format>('texte')
const visibilite = ref<'public' | 'prive'>('public')
const options = ref<Option[]>([nouvelleOption(), nouvelleOption()])
const message = ref('')
const emit = defineEmits<{ publier: [sondage: { titre: string; description: string | null; format: Format; visibilite: 'public' | 'prive'; options: { texte: string; fichier: File | null }[] }] }>()
const formats: { valeur: Format; label: string }[] = [
  { valeur: 'texte', label: 'Texte' }, { valeur: 'image', label: 'Images' }, { valeur: 'video', label: 'Vidéos' }
]

function changerFormat(valeur: Format) {
  if (format.value === valeur) return
  format.value = valeur
  options.value = options.value.map(o => ({ ...o, fichier: null }))
}

function choisirFichier(option: Option, event: Event) {
  const input = event.target as HTMLInputElement
  option.fichier = input.files?.[0] ?? null
}

function supprimerOption(id: number) {
  if (options.value.length > 2) options.value = options.value.filter(o => o.id !== id)
}

function publierSondage() {
  message.value = ''
  if (!titre.value.trim() || (descriptionActive.value && descriptionRequise.value && !description.value.trim())) {
    message.value = 'Veuillez remplir les champs obligatoires.'; return
  }
  if (options.value.some(o => format.value === 'texte' ? !o.texte.trim() : !o.fichier || !o.fichier.type.startsWith(format.value + '/'))) {
    message.value = 'Veuillez compléter toutes les options avec le format choisi.'; return
  }
  const sondage = {
    titre: titre.value.trim(), description: descriptionActive.value ? description.value.trim() : null,
    format: format.value, visibilite: visibilite.value,
    options: options.value.map(o => ({ texte: o.texte.trim(), fichier: format.value === 'texte' ? null : o.fichier }))
  }
  emit('publier', sondage)
  message.value = 'Sondage créé pour cette session.'
}

</script>

<template>
  <main class="page">
    <div class="fil">MES SONDAGES / CRÉATION</div>
    <div class="intro"><div><h1>Créer un sondage</h1><p>Une question, plusieurs points de vue. À vous de lancer la discussion.</p></div><span class="brouillon">Brouillon</span></div>
    <form @submit.prevent="publierSondage" @input="message = ''">
      <div class="colonnes">
        <section class="panneau contenu">
          <h2><span>01</span> Le contenu de votre sondage</h2>
          <p class="aide">Renseignez votre question et les réponses proposées.</p>
          <hr />
          <label for="titre">Titre du sondage <span class="accent">*</span></label>
          <input id="titre" v-model="titre" placeholder="Titre :" required />
          <div class="ligne-description"><label for="description">Description</label><label class="interrupteur"><span>{{ descriptionActive ? 'Oui' : 'Non' }}</span><input v-model="descriptionActive" type="checkbox" aria-label="Activer la description" /><span class="curseur"></span></label></div>
          <template v-if="descriptionActive">
            <textarea id="description" v-model="description" placeholder="....." :required="descriptionRequise" rows="3"></textarea>
            <label class="case"><input v-model="descriptionRequise" type="checkbox" /> Description requise</label>
          </template>
          <hr />
          <h3>Options de réponse</h3><p class="aide">Choisissez le format des réponses.</p>
          <div class="formats" role="group" aria-label="Format des réponses">
            <button v-for="f in formats" :key="f.valeur" type="button" :class="{ selection: format === f.valeur }" :aria-pressed="format === f.valeur" @click="changerFormat(f.valeur); message = ''">{{ f.label }}</button>
          </div>
          <div v-for="(option, index) in options" :key="option.id" class="option">
            <span class="numero">{{ index + 1 }}</span>
            <input v-if="format === 'texte'" v-model="option.texte" :aria-label="`Option ${index + 1}`" :placeholder="`Option ${index + 1} :`" required />
            <input v-else :key="format" type="file" :accept="format + '/*'" :aria-label="`Fichier option ${index + 1}`" required @change="choisirFichier(option, $event)" />
            <button type="button" class="supprimer" :disabled="options.length <= 2" :aria-label="`Supprimer option ${index + 1}`" @click="supprimerOption(option.id)">×</button>
          </div>
          <button class="ajouter" type="button" @click="options.push(nouvelleOption())">+ Ajouter une option</button>
        </section>
        <aside>
          <section class="panneau parametres">
            <h2><span>02</span> Paramètres</h2>
            <fieldset><legend>Qui peut répondre ?</legend>
              <label class="choix" :class="{ selection: visibilite === 'public' }"><input v-model="visibilite" type="radio" value="public" /><span>Public<small>Accessible à tous</small></span></label>
              <label class="choix" :class="{ selection: visibilite === 'prive' }"><input v-model="visibilite" type="radio" value="prive" /><span>Privé<small>Uniquement via votre lien</small></span></label>
            </fieldset>
            <hr /><p>Prêt à partager votre question ?</p><p class="aide">Vous pourrez diffuser le lien après publication.</p>
          </section>
          <div class="conseil"><strong>Une bonne question fait la différence</strong><p>Privilégiez un titre court et des options claires pour faciliter les réponses.</p></div>
        </aside>
      </div>
      <footer class="bas"><p role="status">{{ message || 'Votre sondage n’est pas encore publié.' }}</p><button class="publier" type="submit">Publier le sondage</button></footer>
    </form>
  </main>
</template>
