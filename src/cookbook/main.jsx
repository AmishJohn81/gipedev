import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { availableIngredients, barCategories, clean, liquors, matches, missing, split, tagList, tagsForCategory, unique } from './search.mjs'
import './style.css'

const base = (import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:10000' : '')) + '/api/vault'
const categories = ['Breakfast', 'Main dishes', 'Side dishes', 'Soups', 'Salads', 'Appetizers', 'Desserts', 'Baking', 'Drinks', 'Cocktails', 'Other']
const key = 'sylvia-session'
function logout() {
  sessionStorage.removeItem(key)
  location.reload()
}

async function api(path = '', method = 'GET', data) {
  const headers = {}
  if (data !== undefined) headers['Content-Type'] = 'application/json'
  if (path !== '/session') headers.Authorization = 'Bearer ' + sessionStorage.getItem(key)
  const response = await fetch(base + path, { method, headers, body: JSON.stringify(data), cache: 'no-store' })
  if (response.status === 401 && path !== '/session') logout()
  if (!response.ok) throw Error(response.status === 403 ? 'This Google account isn’t on the family list.'
    : response.status === 409 ? 'Someone else made a change. Reload before trying again.'
    : response.status === 400 ? 'Check the recipe fields and photo size.'
    : 'Couldn’t reach the library. Please try again.')
  if (response.status !== 204) return response.json()
}

function Login() {
  const button = useRef()
  const [message, set] = useState('Connecting…')
  useEffect(() => {
    api('/session').then(({ clientId }) => {
      if (!clientId) return set('The family sign-in list and Google client ID need to be configured.')
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.onerror = () => set('Google sign-in could not load. Refresh to try again.')
      script.onload = () => {
        set('')
        window.google.accounts.id.initialize({ client_id: clientId, callback: async ({ credential }) => {
          try {
            const { token } = await api('/session', 'POST', credential)
            sessionStorage.setItem(key, token)
            location.reload()
          } catch (e) { set(e.message) }
        } })
        window.google.accounts.id.renderButton(button.current, { theme: 'outline', size: 'large', shape: 'pill' })
      }
      document.head.append(script)
    }).catch(e => set(e.message))
  }, [])
  return <main className="login"><div className="paper">
    <Seal/><small>Our family cookbook</small><h1>Sylvia’s<br/>Recipe Library</h1>
    <p>Family favorites, handwritten memories<br/>and drinks to share.</p>
    <div ref={button}/><p role="status">{message || 'Sign in with your invited Google account.'}</p>
  </div></main>
}

function Seal() {
  return <svg width="74" height="74" viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <circle cx="40" cy="40" r="38" strokeWidth="1"/>
    <circle cx="40" cy="40" r="35" strokeDasharray="1 3"/>
    <g strokeLinejoin="round" strokeLinecap="round" strokeWidth="1.6">
      <path d="M40 58Q29 51 15 54V32Q29 29 40 36Q51 29 65 32V54Q51 51 40 58V36M12 37V58Q26 55 40 62Q54 55 68 58V37"/>
      <path d="M20 38Q28 37 35 41M20 43Q28 42 35 46M20 48Q28 47 35 51M60 38Q52 37 45 41M60 43Q52 42 45 46M60 48Q52 47 45 51"/>
      <path d="M40 32Q38 23 47 14M40 28Q29 27 28 17Q38 18 40 28M41 30Q44 21 55 21Q50 31 41 30"/>
    </g>
  </svg>
}

function Photo({ recipe }) {
  const [src, set] = useState()
  const ref = useRef()
  useEffect(() => {
    if (!recipe.hasPhoto) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect()
        api('/' + recipe.id + '/photo').then(r => set(r.photo)).catch(() => set('error'))
      }
    })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [recipe.id, recipe.revision, recipe.hasPhoto])
  return <div className="photo" ref={ref}>{src === 'error' ? 'Photo unavailable' : src
    ? <img src={src} alt={recipe.card.name}/> : <Seal/>}</div>
}

async function compress(file) {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1400 / Math.max(image.width, image.height))
  canvas.width = image.width * scale
  canvas.height = image.height * scale
  canvas.getContext('2d').drawImage(image, 0, 0)
  image.close()
  const result = canvas.toDataURL('image/jpeg', .8)
  if (result.length > 2000000) throw Error()
  return result
}

function TotalTime({ minutes }) {
  const hours = Math.floor(minutes / 60)
  const remaining = minutes % 60
  return <div className="total-time"><b>Total time</b> · {minutes
    ? <time dateTime={`PT${minutes}M`}>{hours} {hours === 1 ? 'hour' : 'hours'} {remaining} {remaining === 1 ? 'minute' : 'minutes'}</time>
    : 'Not set'}</div>
}

function TagPicker({ tags, value, onChange, cocktails }) {
  const [draft, setDraft] = useState('')
  const [added, setAdded] = useState([])
  const selected = new Set(split(value))
  const options = tagList(...tags, ...added, value)
  const query = clean(draft)
  const matches = options.filter(name => clean(name).includes(query))

  function add() {
    const names = tagList(draft)
    if (!names.length) return
    const all = tagList(...options, ...names)
    setAdded(tagList(...added, ...names))
    const checked = new Set([...selected, ...names.map(clean)])
    onChange(all.filter(name => checked.has(clean(name))).join(', '))
    setDraft('')
  }

  return <details className="tag-picker">
    <summary>{cocktails ? 'Cocktail tags' : 'Recipe tags'} · {value || 'Choose or add tags'}</summary>
    <div className="row">
      <input type="search" aria-label="Search or add tags" placeholder="Search or add tags" value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            add()
          }
        }}/>
      <button type="button" disabled={!tagList(draft).length} onClick={add}>
        {matches.some(name => clean(name) === query) ? 'Select tag' : 'Add tag'}
      </button>
    </div>
    {query && !matches.length && <p role="status">No matching tags. Choose Add tag to create one.</p>}
    <div className="tag-options">
      {matches.map(name => <label className="check" key={clean(name)}>
        <input type="checkbox" checked={selected.has(clean(name))}
          onChange={e => onChange(options.filter(option =>
            option === name ? e.target.checked : selected.has(clean(option))
          ).join(', '))}/>
        {name}
      </label>)}
    </div>
  </details>
}

function Editor({ recipe, newCocktail, names, recipes, run }) {
  const [card, set] = useState(recipe?.card || { name:'', category:newCocktail ? 'Cocktails' : 'Main dishes', yield:'', tags:'', spirits:'', ingredients:[{amount:'', name:''}], directions:'', notes:'' })
  const [photo, setPhoto] = useState(null)
  const [processing, busy] = useState(false)
  const [error, warn] = useState('')
  const update = (field, value) => set({ ...card, [field]: value })
  const cocktails = card.category === 'Cocktails'
  const kind = cocktails ? 'cocktail' : 'recipe'
  const field = (key, label, placeholder, required = false, Tag = 'input') =>
    <label>{label}<Tag required={required} value={card[key] ?? ''} placeholder={placeholder} onChange={e => update(key, e.target.value)}/></label>
  function submit(e) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const totalMinutes = cocktails ? null : Number(data.get('hours')) * 60 + Number(data.get('minutes'))
    if (!cocktails && (!Number.isInteger(totalMinutes) || totalMinutes < 1 || totalMinutes > 2147483647)) {
      const minutes = e.currentTarget.elements.minutes
      minutes.setCustomValidity('Enter a valid total time of at least one minute.')
      minutes.reportValidity()
      minutes.setCustomValidity('')
      return
    }
    const ingredients = card.ingredients.map(i => ({ ...i, name:i.name.trim() }))
    if (!card.name.trim() || !card.directions.trim() || ingredients.some(i => !i.name)
      || (card.category === 'Cocktails' && !split(card.spirits).length)) return warn('Fill in the recipe name, ingredients, directions and any spirits.')
    run(async () => {
      const { id } = await api(recipe ? '/' + recipe.id : '', recipe ? 'PUT' : 'POST', {
        card: { ...card, totalMinutes, yield: cocktails ? '' : card.yield,
          name:card.name.trim(), ingredients, spirits:cocktails ? card.spirits : '' },
        photo, revision:recipe?.revision
      })
      return id
    })
  }
  return <form className="paper" onSubmit={submit}>
    <h1>{recipe ? 'Edit' : 'New'} {kind}</h1>
    {cocktails ? <>
      {field('name','Cocktail name','Gin fizz',true)}
      {field('spirits','Spirits, separated by commas','Gin, vodka or spirit-free',true)}
      {field('drinkware','Drinkware','Rocks glass, coupe, highball…')}
      {field('servingStyle','Serving style','On the rocks, up, neat…')}
    </> : <>
    {field('name','Recipe name','Grandma’s Sunday sauce', true)}
    <label>Category<select value={card.category} onChange={e => update('category', e.target.value)}>{categories.filter(c => c !== 'Cocktails').map(c => <option key={c}>{c}</option>)}</select></label>
    <fieldset className="duration">
      <legend>Total time</legend>
      <div className="pair">
        <label>Hours<input name="hours" type="number" inputMode="numeric" min="0" placeholder="0"
          defaultValue={card.totalMinutes ? Math.floor(card.totalMinutes / 60) : ''}/></label>
        <label>Minutes<input name="minutes" type="number" inputMode="numeric" min="0" max="59" placeholder="0"
          defaultValue={card.totalMinutes ? card.totalMinutes % 60 : ''}/></label>
      </div>
    </fieldset>
    {field('yield','Makes','4 servings')}
    </>}
    <TagPicker cocktails={cocktails} tags={tagsForCategory(recipes, card.category)}
      value={card.tags} onChange={value => update('tags', value)}/>
    <h2>Ingredients</h2>
    {cocktails && <>
      <p>Keep quantities separate. Use the same names as the family bar for cocktail matches.</p>
      <datalist id="ingredients">{names.map(n => <option key={n}>{n}</option>)}</datalist>
    </>}
    {card.ingredients.map((item,i) => <div className="line" key={i}>
      {['amount','name'].map(k => <input key={k} aria-label={k + ' ' + (i+1)} placeholder={k === 'name' ? 'Ingredient' : 'Amount'}
        list={cocktails && k === 'name' ? 'ingredients' : undefined} maxLength={120} required={k === 'name'} value={item[k]}
        onChange={e => update('ingredients', card.ingredients.map((row,j) => i === j ? {...row,[k]:e.target.value} : row))}/>)}
      <button type="button" disabled={card.ingredients.length === 1} aria-label="Remove ingredient" onClick={() => update('ingredients',card.ingredients.filter((_,j) => i !== j))}>×</button>
    </div>)}
    <button type="button" onClick={() => update('ingredients',[...card.ingredients,{name:'',amount:''}])}>+ Ingredient</button>
    {field('directions','Directions','One step per line',true,'textarea')}
    {field('notes','Notes','Variations, memories or tips',false,'textarea')}
    <label>Photo<input type="file" accept="image/*" disabled={processing} onChange={async e => {
      const file = e.target.files[0]
      if (!file) return
      busy(true)
      warn('')
      try { setPhoto(await compress(file)) } catch { warn('Couldn’t read that photo. Try a smaller JPEG or PNG.') }
      finally { busy(false) }
    }}/></label>
    {photo ? <img src={photo} alt="Preview"/> : photo === null && recipe?.hasPhoto && <Photo recipe={recipe}/>}
    {(photo || (photo === null && recipe?.hasPhoto)) && <button type="button" onClick={() => setPhoto('')}>Remove photo</button>}
    <p role="alert">{error}</p><button className="primary" disabled={processing}>Save {kind}</button>
  </form>
}

function Detail({ recipe, star, bar, run }) {
  const c = recipe.card
  const need = missing(c, bar)
  function deleteRecipe() {
    if (!window.confirm('Permanently delete “' + c.name + '” from the family cookbook? This removes its photo and everyone’s favorite link.')) return
    run(async () => {
      await api('/' + recipe.id + '?revision=' + recipe.revision, 'DELETE')
      return '#'
    })
  }
  return <article className="paper">
    <small>{c.category}</small><h1>{c.name}</h1>
    <div className="row">{star(recipe)}{recipe.mine && <a href={'#edit/' + recipe.id}>Edit {c.category === 'Cocktails' ? 'cocktail' : 'recipe'}</a>}</div>
    {c.category !== 'Cocktails' && <TotalTime minutes={c.totalMinutes}/>}
    {c.category === 'Cocktails' && <>
      {c.drinkware?.trim() && <div><b>Drinkware</b> · {c.drinkware}</div>}
      {c.servingStyle?.trim() && <div><b>Serving style</b> · {c.servingStyle}</div>}
    </>}
    <p>{[c.category !== 'Cocktails' && c.yield && 'Makes · ' + c.yield, c.spirits, c.tags].filter(Boolean).join('  /  ')}</p>
    {recipe.hasPhoto && <Photo recipe={recipe}/>}
    <form className="checklist" key={recipe.revision}>
    <h2>Ingredients</h2>
    {c.ingredients.map((i,index) => <label className="check" key={index}><input type="checkbox"/><span><b>{i.amount}</b> {i.name}</span></label>)}
    {c.category === 'Cocktails' && <p>{need.length ? 'Missing from bar · ' + need.map(i => i.name).join(', ') : 'Everything is on hand'}</p>}
    <h2>Directions</h2>
    <ol>{c.directions.split('\n').filter(s => s.trim()).map((step,index) =>
      <li key={index}><label className="check"><input type="checkbox"/><span>{step}</span></label></li>
    )}</ol>
    <button type="reset">Uncheck all</button>
    </form>
    {c.notes && <aside><h2>Notes</h2>{c.notes}</aside>}
    {recipe.mine && <button className="delete" onClick={deleteRecipe}>Delete recipe</button>}
  </article>
}

function Bar({ inventory, bar, names, run }) {
  const stock = (name, category, enabled = true, input) => run(async () => {
    await api('/bar', 'PUT', { name, category, enabled })
    if (input) input.value = ''
  })
  const suggestions = names.filter(n => !bar.includes(n))
  return <section className="paper">
    <h2>Family Bar</h2>
    <p>Add bottles by brand. A gin brand counts for recipes calling for gin. When a recipe names a brand, only that brand matches.</p>
    <datalist id="stockNames">{suggestions.map(n => <option key={n}>{n}</option>)}</datalist>
    <div className="bar-grid">{barCategories.map(category => {
      const items = inventory.filter(item => item.category === category)
      const placeholder = liquors.includes(category) ? 'Brand name' : { Liqueurs:'Triple sec', Mixers:'Tonic water', Other:'Lime juice' }[category]
      return <details className="shelf" key={category} open>
        <summary>{category} <span>{items.length}</span></summary>
        <form className="row" onSubmit={e => {
          e.preventDefault()
          const input = e.currentTarget.elements.stock
          if (input.value.trim()) stock(input.value.trim(), category, true, input)
        }}>
          <input name="stock" list="stockNames" aria-label={category + ' item'} placeholder={placeholder} maxLength={120} required/>
          <button aria-label={'Add to ' + category}>Add</button>
        </form>
        {items.map(({ name }) => <div className="bottle" key={name}>
          <span>{name}</span>
          <select aria-label={'Move ' + name + ' to'} value="" onChange={e => stock(name, e.target.value)}>
            <option value="" disabled>Move</option>
            {barCategories.filter(c => c !== category).map(c => <option key={c}>{c}</option>)}
          </select>
          <button aria-label={'Remove ' + name} onClick={() => stock(name, category, false)}>×</button>
        </div>)}
      </details>
    })}</div>
    {suggestions.length > 0 && <details className="bar-suggestions"><summary>Ingredients in our cocktails</summary>
      {suggestions.map(name => <div className="bottle" key={name}><span>{name}</span>
        <select aria-label={'Add ' + name + ' to'} value="" onChange={e => stock(name, e.target.value)}>
          <option value="" disabled>Add to…</option>
          {barCategories.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>)}
    </details>}
  </section>
}

function App() {
  const [page, go] = useState(location.hash.slice(1))
  const [library, set] = useState()
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [query, search] = useState('')
  const [category, setCategory] = useState(() =>
    new URLSearchParams(location.search).get('view') === 'cocktails' ? 'Cocktails' : ''
  )
  function choose(value) {
    const url = new URL(location.href)
    if (value === 'Cocktails') url.searchParams.set('view', 'cocktails')
    else url.searchParams.delete('view')
    history.replaceState(history.state, '', url)
    setCategory(value)
  }
  const [spirit, select] = useState('')
  const [ready, toggle] = useState(false)
  async function run(action) {
    if (busy) return
    wait(true)
    warn('')
    try {
      const next = await action?.()
      set(await api())
      if (next) location.hash = next
    } catch (e) { warn(e.message) }
    finally { wait(false) }
  }
  useEffect(() => {
    run()
    function navigate() { go(location.hash.slice(1)); warn(''); window.scrollTo(0,0) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  async function backup() {
    try {
      const data = await api('/backup')
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)], { type:'application/json' }))
      a.download = 'sylvias-recipes-' + data.exportedUtc.slice(0,10) + '.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href),60000)
    } catch (e) { warn(e.message) }
  }
  const { recipes = [], favorites = [], inventory = [] } = library || {}
  const bar = availableIngredients(inventory)
  const drinks = recipes.filter(r => r.card.category === 'Cocktails')
  const names = unique(drinks.flatMap(r => r.card.ingredients.map(i => clean(i.name))))
  const cocktails = category === 'Cocktails'
  const results = recipes.filter(r => matches(r.card, {query, category, spirit:cocktails && spirit, ready:cocktails && ready},bar))
    .sort((a,b) => a.card.name.localeCompare(b.card.name))
  const recipe = recipes.find(r => r.id === page.replace(/^edit\//,''))
  function star(r) {
    const on = favorites.includes(r.id)
    return <button className="heart" aria-label={'Favorite ' + r.card.name} aria-pressed={on}
      onClick={() => run(() => api('/' + r.id + '/favorite','PUT',!on))}>{on ? '♥' : '♡'}</button>
  }
  return <main>
    <header className="row"><a className="brand" href="/cookbook/"><Seal/>Sylvia’s Recipe Library</a>
      <a className="primary" href="#new">+ Add recipe</a>
      <a className="primary cocktail-link" href="#new-cocktail">+ Add cocktail</a>
      <details><summary>Account</summary><aside>{library?.member}<button onClick={backup}>Download backup</button><button onClick={logout}>Sign out</button></aside></details>
    </header>
    {error && <p className="error" role="alert">{error} <button onClick={() => run()}>Refresh</button></p>}
    {page && <a className="back" href="#">← Collection</a>}
    <fieldset disabled={busy}>
    {!library ? (busy && 'Opening the cookbook…') : page === 'new' || page === 'new-cocktail' || (page.startsWith('edit/') && recipe?.mine)
      ? <Editor key={page} recipe={recipe} newCocktail={page === 'new-cocktail'} names={unique([...bar,...names])}
          recipes={recipes} run={run}/>
      : page ? recipe ? <Detail key={page} recipe={recipe} star={star} bar={bar} run={run}/> : 'Recipe unavailable.'
      : <>
        <div className="hero"><small>From our family kitchen</small><h1>Recipe Catalogue</h1>
          <input type="search" aria-label="Search recipes" placeholder="Search recipes, ingredients, tags…" value={query} onChange={e => search(e.target.value)}/>
        </div>
        <nav className="row">
          <button aria-pressed={!category} onClick={() => choose('')}>All recipes</button>
          <button aria-pressed={cocktails} onClick={() => choose('Cocktails')}>Cocktails &amp; bar</button>
          <select aria-label="Category" value={category} onChange={e => choose(e.target.value)}>
            <option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}
          </select>
        </nav>
        {cocktails && <>
          <Bar inventory={inventory} bar={bar} names={names} run={run}/>
          <div className="row"><select aria-label="Spirit" value={spirit} onChange={e => select(e.target.value)}>
            <option value="">All spirits</option>{unique(drinks.flatMap(r => split(r.card.spirits))).map(s => <option key={s}>{s}</option>)}
          </select><label className="check"><input type="checkbox" checked={ready} onChange={e => toggle(e.target.checked)}/>Can make now</label></div>
        </>}
        <div className="favorites"><b>♥ Favorites</b>{favorites.length ? recipes.filter(r => favorites.includes(r.id)).map(r => <a key={r.id} href={'#'+r.id}>{r.card.name}</a>) : 'Tap a heart to pin a recipe here.'}</div>
        <h2>{category || 'The collection'} · {results.length}</h2>
        <div className="grid">{results.map(r => <section className="tile" key={r.id}>
          <a href={'#'+r.id}><Photo recipe={r}/><div><small>{r.card.category}</small><h2>{r.card.name}</h2>
            {r.card.category !== 'Cocktails' && <TotalTime minutes={r.card.totalMinutes}/>}
            {r.card.spirits} {r.card.tags}</div></a>{star(r)}
        </section>)}</div>
        {!results.length && <div className="paper">{recipes.length ? 'No matches. Try a different ingredient or filter.' : 'Your cookbook is ready for its first entry.'} {cocktails ? <a href="#new-cocktail">Add a cocktail</a> : <a href="#new">Add a recipe</a>}</div>}
      </>}
    </fieldset>
  </main>
}

createRoot(document.getElementById('root')).render(sessionStorage.getItem(key) ? <App/> : <Login/>)

