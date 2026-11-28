interface LogoProps {
  className?: string;
}

export function Logo({ className = '' }: LogoProps) {
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 160 160"
        role="img"
        aria-hidden="true"
        className="h-9 w-9 shrink-0 drop-shadow-sm"
      >
        <defs>
          <linearGradient id="giliranLogoBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0B4F43" />
            <stop offset="52%" stopColor="#0F766E" />
            <stop offset="100%" stopColor="#14B8A6" />
          </linearGradient>
        </defs>
        <rect width="160" height="160" rx="38" fill="url(#giliranLogoBg)" />
        <rect
          x="3"
          y="3"
          width="154"
          height="154"
          rx="35"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.18"
          strokeWidth="2"
        />
        <path
          d="M30 52a10 10 0 0 1 10-10h80a10 10 0 0 1 10 10v16a12 12 0 0 0 0 24v16a10 10 0 0 1-10 10H40a10 10 0 0 1-10-10V92a12 12 0 0 0 0-24V52Z"
          fill="#FFFFFF"
          fillOpacity="0.14"
          stroke="#FFFFFF"
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <line
          x1="96"
          y1="48"
          x2="96"
          y2="112"
          stroke="#FCD34D"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray="6 8"
        />
        <line
          x1="48"
          y1="68"
          x2="78"
          y2="68"
          stroke="#FFFFFF"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <line
          x1="48"
          y1="82"
          x2="70"
          y2="82"
          stroke="#FFFFFF"
          strokeOpacity="0.72"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <line
          x1="48"
          y1="95"
          x2="62"
          y2="95"
          stroke="#FFFFFF"
          strokeOpacity="0.45"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <line
          x1="108"
          y1="68"
          x2="118"
          y2="68"
          stroke="#FFFFFF"
          strokeOpacity="0.85"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <line
          x1="108"
          y1="80"
          x2="115"
          y2="80"
          stroke="#FFFFFF"
          strokeOpacity="0.55"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <line
          x1="108"
          y1="92"
          x2="118"
          y2="92"
          stroke="#FFFFFF"
          strokeOpacity="0.85"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
      </svg>
      <span className="font-sans text-xl font-extrabold tracking-[0.06em] bg-gradient-to-r from-[#0B4F43] via-[#0F766E] to-[#115E59] bg-clip-text text-transparent">
        GILIRAN
      </span>
    </div>
  );
}
