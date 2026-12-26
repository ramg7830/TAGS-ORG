// Line ornaments are decorative and inherit their color from the surrounding text.
export function Flourish({ className = '' }) {
  return (
    <svg aria-hidden="true" className={'flourish ' + className} viewBox="0 0 100 18" fill="currentColor">
      <path d="M0 9 68 8.45V9.55Z" />
      <path d="m61 9 6-2.6L74 9l-7 2.6ZM75 9c8-5 13-3 18 0-5 3-10 5-18 0ZM95 9l2.5-2.5L100 9l-2.5 2.5Z" />
      <path d="M70 5C76 0 81 2 85 4 78 3 76 7 70 5ZM70 13c6 5 11 3 15 1-7 1-9-3-15-1Z" />
    </svg>
  )
}

export function Decoration({ children }) {
  return (
    <div className="decoration">
      <Flourish />{children}<Flourish />
    </div>
  )
}

function Corner() {
  return (
    <svg viewBox="0 0 72 72" aria-hidden="true" fill="currentColor">
      <path fillRule="evenodd" d="M0 0H72C57 0 62 8 51 6 43 5 42 11 36 11 29 11 27 8 22 14Q21 21 14 22C8 27 11 29 11 36 11 42 5 43 6 51 8 62 0 57 0 72ZM6 5C11 5 15 10 16 16 10 15 5 11 6 5ZM16 4Q25 2 34 5L20 8ZM4 16Q2 25 5 34L8 20Z"/>
      <path d="M14 29C16 19 22 23 29 14 29 23 20 24 14 29ZM24 26Q29 29 34 20 27 20 24 26ZM26 24Q29 29 20 34 20 27 26 24Z"/>
      <circle cx="15" cy="35" r="1.6" /><circle cy="15" cx="35" r="1.6" />
    </svg>
  )
}

export function PhotoCorners() {
  return <span className="corners" aria-hidden="true"><Corner /><Corner /><Corner /><Corner /></span>
}
