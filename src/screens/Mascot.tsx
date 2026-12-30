import tiger from './tiger.webp';


type Reaction = 'welcome' | 'study' | 'correct' | 'retry' | 'complete';

// Each 512px cell is aligned to the same floor before the jump is animated.
export function Mascot({ reaction }: { reaction: Reaction }) {
  if (reaction === 'study') return <Studying />;
  return <span key={reaction} className={`tiger ${reaction}`} aria-hidden="true">
    <span className="actor">
      {reaction === 'welcome' ? <>
        <span className="pose greeting" />
        <span className="pose paw" />
      </> : reaction === 'retry' ? <>
        <span className="pose surprised" />
        <span className="pose sad" />
      </> : <>
        <span className="pose crouch" />
        <span className="pose leap" />
        <span className="pose landing" />
      </>}
    </span>
    <span className="ground" />
  </span>;
}

function Studying() {
  return <svg className="tiger study" viewBox="0 0 1120 992"
    aria-hidden="true" focusable="false">
    <svg width="1060" height="992" overflow="hidden">
      <image href={tiger} width="1586" height="992" />
    </svg>
    {/* Rotate the marks toward the tiger sitting across the notebook. */}
    <path d="M576 687L631 673L649 786L594 796Z" fill="#fff5e7" />
    <g stroke="#780bd2" strokeWidth="10" strokeLinecap="round" fill="none">
      {[0, 1, 2].map(i => <path key={i} transform={`translate(${604 + i * 7} ${704 + i * 35}) rotate(180)`} d="M-18 0l12 10 23-25" />)}
    </g>
    <g className="blink">
      <path fill="#fff4e8" d="M398 447Q435 339 535 424L551 478Q510 565 416 510Z
        M635 443Q705 356 758 439L749 507Q667 573 629 490Z" />
      <path fill="none" stroke="#431b0b" strokeWidth="18" strokeLinecap="round"
        d="M424 454Q469 502 527 461M650 465Q697 511 742 459" />
    </g>
    <g transform="translate(732 626) scale(.82)">
      <g className="arm">
        <svg x="-125" y="-248" width="245" height="345" viewBox="1200 308 245 345" overflow="hidden">
          <image href={tiger} width="1586" height="992" />
        </svg>
      </g>
    </g>
  </svg>;
}
