import { useEffect, useState } from 'react'

/** Whole seconds elapsed since `start` (a performance.now() timestamp). */
const Timer: React.FC<{ start: number }> = ({ start }) => {
  const [now, setNow] = useState(start)
  useEffect(() => {
    const id = setInterval(() => {
      setNow(performance.now())
    }, 100)
    return () => {
      clearInterval(id)
    }
  }, [])
  return <>{Math.floor((now - start) / 1000)}</>
}

export default Timer
