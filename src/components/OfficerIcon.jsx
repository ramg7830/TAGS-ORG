const icons = {
  President: (
    <>
      <g fill="#ffed83">
        <circle cx="20" cy="7" r="7" />
        <circle cx="6.5" cy="11" r="4.5" />
        <circle cx="33.5" cy="11" r="4.5" />
      </g>
      <path d="M0 27v-3a7 7 0 0 1 10.5-6A14 14 0 0 0 6 27Zm40 0v-3a7 7 0 0 0-10.5-6A14 14 0 0 1 34 27Z" />
      <path d="M8 31v-3a12 12 0 0 1 24 0v3Z" />
    </>
  ),
  'Vice President': (
    <>
      <path d="M0 7 5 5l5 16-5 2Zm40 0-5-2-5 16 5 2Z" />
      <path fill="#ffed83" d="M33 7 29 20l-8-8-3 3c-2.5 2.5-6-.5-4-3l6-6c2-2 4-2 7-1Z" />
      <path d="M7 7l5-2h6l-6 6c-4 5 2 10 7 6l2-2 8 8c1.6 1.8-.7 4-2.5 2.5l-4-4-1.3 1.3 3 3c1.7 1.8-.7 4.1-2.5 2.5l-3-3-1.3 1.3 1.5 1.5c1.6 1.8-.8 4-2.6 2.4L11.5 25Z" />
    </>
  ),
  Secretary: (
    <>
      <path d="M4 30l1.8-8.5L24 3.3l6.7 6.7-18.2 18.2Zm13-3h20v4H17Z" />
      <path fill="#ffed83" d="m25.5 2 1-1a3 3 0 0 1 4.2 0L33 3.3a3 3 0 0 1 0 4.2l-1 1ZM4 30l1.8-8.5 6.7 6.7Z" />
    </>
  ),
  Treasurer: (
    <>
      <ellipse cx="30.5" cy="4" rx="9.5" ry="4" fill="#ffed83" />
      <ellipse cx="9.5" cy="16" rx="9.5" ry="4" fill="#ffe751" />
      {[[0, 18], [0, 24], [21, 6], [21, 12], [21, 18], [21, 24]].map(([x, y]) => (
        <path key={`${x}-${y}`} transform={`translate(${x} ${y})`} d="M0 0C4 4.6 15 4.6 19 0V4C15 9 4 9 0 4Z" />
      ))}
    </>
  ),
  Parliamentarian: (
    <>
      <g transform="translate(2 2.5) scale(.87) rotate(40 14 12)">
        <path d="M8 6h12v4l20-1a3 3 0 0 1 0 6l-20-1v4H8Z" />
        <path fill="#ffed83" d="M6 0h16v4H6Zm0 20h16v4H6Z" />
      </g>
      <path d="M2 31v-2l3-3h14l3 3v2Z" />
    </>
  ),
  'Cultural Committee Chair': (
    <>
      <path d="M12 5 35 0v23h-4V7l-15 3.3V26h-4Z" />
      <ellipse cx="9.5" cy="26" rx="6.5" ry="5.5" fill="#ffed83" />
      <ellipse cx="28.5" cy="22" rx="6.5" ry="5.5" fill="#ffed83" />
    </>
  ),
}

export default function OfficerIcon({ role }) {
  const icon = icons[role]
  return icon && (
    <svg width="21.25" height="17" viewBox="0 0 40 32" fill="currentColor" aria-hidden="true">
      {icon}
    </svg>
  )
}
