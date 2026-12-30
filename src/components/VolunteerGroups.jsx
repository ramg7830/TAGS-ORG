import { useState } from 'react'

export default function VolunteerGroups({ groups }) {
  const [selected, setSelected] = useState([])
  function toggle(id, checked) {
    setSelected((ids) => checked ? [...ids, id] : ids.filter((value) => value !== id))
  }
  return (
    <fieldset className="wide volunteer-groups">
      <legend>Volunteer groups</legend>
      <p>Choose one or more groups. You can sign up once per group.</p>
      <div>
        {groups.map(({ id, name }, index) => (
          <label className="tick" key={id}>
            <input type="checkbox" name="groupIds" value={id}
              checked={selected.includes(id)} required={index === 0 && !selected.length}
              onChange={(e) => toggle(id, e.target.checked)} />
            {name}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
