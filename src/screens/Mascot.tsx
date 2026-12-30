import tiger from './tiger.webp';
import poses from './tiger-poses.webp';

type Reaction = 'welcome' | 'study' | 'correct' | 'retry' | 'complete';

export function Mascot({ reaction }: { reaction: Reaction }) {
  if (reaction === 'study') return <Studying />;
  return <span key={reaction} className={`tiger ${reaction}`} aria-hidden="true">
    <span className="actor">
      {reaction === 'welcome' ? (
        <span className="pose greeting" />
      ) : reaction === 'retry' ? (
        <span className="pose sad" />
      ) : <>
        <span className="pose crouch" />
        <span className="pose leap" />
        <Recovery />
      </>}
    </span>
    <span className="ground" />
  </span>;
}

// Local coordinates match a 500px standing sprite. The feet never move after impact.
function Recovery() {
  const art = <image href={poses} x="-500" width="1000" height="500" />;
  return <svg className="recovery" viewBox="0 0 500 500">
    <g stroke="#391606" strokeWidth="7" strokeLinejoin="round" fill="#ff8900">
      {[false, true].map(right => <g key={String(right)} transform={right ? 'translate(460 0) scale(-1 1)' : undefined}>
        <g className="knee">
          <path d="M165 338Q146 338 157 437H217L228 344Q195 327 165 338Z" />
          <path fill="#58220b" stroke="none" d="M155 392Q220 409 158 413Z" />
        </g>
        <svg x="129" y="418" width="100" height="60" viewBox="129 418 100 60" overflow="hidden">
          {art}
        </svg>
      </g>)}
      <g className="torso">
        <path d="M166 340C112 380 105 322 111 302C116 266 94 270 83 282C57 306 43 252 85 241Q142 227 148 302L174 315Z" />
        <path d="M186 230Q142 266 158 354Q230 378 302 354Q315 269 275 230Z" />
        <ellipse cx="230" cy="307" rx="45" ry="62" fill="#ffe3c5" stroke="none" />
        <g className="near-arm">
          <g clipPath="url(#left-sleeve)">{art}</g>
        </g>
        <g className="far-arm">
          <g clipPath="url(#right-sleeve)">{art}</g>
        </g>
        <g clipPath="url(#tiger-head)">{art}</g>
      </g>
    </g>
    <defs>
      <clipPath id="left-sleeve"><path d="M115 354L150 284L180 249L197 264L166 340Q189 390 116 387Z" /></clipPath>
      <clipPath id="right-sleeve"><path d="M264 264L283 249L337 309L356 379L293 386L296 342Z" /></clipPath>
      <clipPath id="tiger-head"><polygon points="95 12 430 12 430 194 340 208 287 250 253 261 193 261 160 242 95 203" /></clipPath>
    </defs>
  </svg>;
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
