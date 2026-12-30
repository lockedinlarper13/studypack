import tiger from './tiger.webp';

type Reaction = 'welcome' | 'study' | 'correct' | 'retry' | 'complete';

export function Mascot({ reaction }: { reaction: Reaction }) {
  return <img key={reaction} className={`tiger ${reaction}`} src={tiger}
    alt="" width="640" height="640" />;
}
