"use client";

export function CartographyBackdrop() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none fixed inset-0 h-full w-full opacity-55"
    >
      <defs>
        <linearGradient id="nh16-corridor" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#B8843E" />
          <stop offset="48%" stopColor="#3B6E82" />
          <stop offset="100%" stopColor="#447A68" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="rgba(27,35,33,0.11)" strokeWidth="1">
        <path d="M-80,760 C240,680 390,480 680,450 C980,420 1160,210 1520,140" />
        <path d="M-60,820 C270,730 430,520 710,490 C1020,460 1200,260 1540,190" />
        <path d="M-40,690 C210,610 350,420 640,390 C940,360 1110,160 1480,90" />
        <path d="M120,930 C410,780 620,650 860,600 C1120,545 1290,410 1500,320" />
        <ellipse cx="320" cy="240" rx="220" ry="130" />
        <ellipse cx="320" cy="240" rx="150" ry="86" />
        <ellipse cx="1090" cy="680" rx="260" ry="150" />
        <ellipse cx="1090" cy="680" rx="170" ry="96" />
      </g>

      <path
        d="M110,790 Q460,570 760,460 T1320,160"
        fill="none"
        stroke="rgba(27,35,33,0.14)"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M110,790 Q460,570 760,460 T1320,160"
        fill="none"
        stroke="url(#nh16-corridor)"
        strokeWidth="2.5"
        strokeDasharray="10 14"
      />

      <g
        fontFamily="var(--font-jetbrains), monospace"
        fontSize="10"
        fill="#1B2321"
        opacity="0.62"
      >
        <circle cx="170" cy="750" r="5" fill="#B8843E" />
        <text x="184" y="754">KHORDHA BYPASS</text>
        <circle cx="520" cy="548" r="6" fill="#C96452" />
        <text x="534" y="552">PITAPALLI · NH-16</text>
        <circle cx="890" cy="392" r="6" fill="#447A68" />
        <text x="904" y="396">AIIMS BBSR L1</text>
        <circle cx="1260" cy="196" r="5" fill="#3B6E82" />
        <text x="1150" y="182">SCB CUTTACK L1</text>
      </g>
    </svg>
  );
}
