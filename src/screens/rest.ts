// The screens nobody needs before their first tap. They are one file of their own, and later.tsx gets it.
// A new screen that is not needed at once belongs here too.
import { FindClass } from './FindClass';
import { Game } from './Game';
import { MakePack } from './MakePack';
import { Recall } from './Recall';
import { Receive } from './Receive';
import { Send } from './Send';
import * as Uploads from './Uploads';

// While uploads are closed, their screens are not in the app at all.
const open = import.meta.env.VITE_UPLOADS, nothing = () => null;
export const Offer = open ? Uploads.Offer : nothing, OfferButton = open ? Uploads.OfferButton : nothing, Report = open ? Uploads.Report : nothing;
export { FindClass, Game, MakePack, Recall, Receive, Send };
export const address = import.meta.url; // where this file is, so src/offline.ts can look if it is saved
