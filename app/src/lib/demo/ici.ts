import { langue } from '../i18n/index.ts';
import { HubDemo } from './hub.ts';

/** Le hub de cet onglet, un seul pour toute l'interface. Recharger la page le remet à neuf ;
 * la langue est déjà choisie, il ne se charge qu'à la première demande. */
export const hub = new HubDemo({ langue });
