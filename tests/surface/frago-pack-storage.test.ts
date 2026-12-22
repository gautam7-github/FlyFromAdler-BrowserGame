import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaults, restore, save } from '../../src/controller/core'

describe('Controller setup recovery and offline fallback',()=>{
 afterEach(()=>vi.unstubAllGlobals())
 it('survives unavailable storage and damaged history without corrupting legacy choices',()=>{
  const store=new Map<string,string>()
  vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)})
  save('last',{...defaults,airport:'ALDER',mode:'sandbox'})
  expect(restore('last',defaults)).toMatchObject({airport:'ALDER',mode:'sandbox'})
  for(const bad of ['','{','{}','[null]','[{"completed":true}]','false']){
   store.set('tower.1.history',bad)
   expect(restore('history',[])).toEqual([])
  }
  store.set('tower.1.last','{"airport":"BROKEN","mode":null}')
  const options={...defaults,...restore('last',{})}
  expect(['ALDER']).toContain(options.airport)
  expect(['sandbox','shift','endless']).toContain(options.mode)
  vi.stubGlobal('localStorage',{getItem(){throw Error('storage disabled')},setItem(){throw Error('storage disabled')}})
  expect(()=>save('last',defaults)).not.toThrow()
  expect(restore('last',defaults)).toEqual(defaults)
 })
 it('installs the worker under a nested path and serves cached navigation and assets without network',async()=>{
  // Execute the actual source worker against a CacheStorage stand-in. This
  // covers its routing logic, not browser registration or private-host policy.
  const scope='https://tower.invalid/game/'
  const urls=['./index.html','./assets/client.js']
  const source=readFileSync(new URL('../../scripts/build/service-worker.js',import.meta.url),'utf8')
   .replace('"__PRE_CACHE__"',JSON.stringify(urls)).replace('"__BUILD__"','"review"')
  const events=new Map<string,(e:unknown)=>void>()
  const cached=new Set<string>()
  const cache={addAll:(files:string[])=>files.forEach(f=>cached.add(new URL(f,scope).href)),match:(r:string|{url:string})=>{
   const url=typeof r==='string'?new URL(r,scope).href:r.url
   return cached.has(url)?url:undefined
  }}
  runInNewContext(source,{URL,self:{registration:{scope},addEventListener:(key:string,fn:(e:unknown)=>void)=>events.set(key,fn),
   skipWaiting:()=>{},clients:{claim:()=>{}}},caches:{open:async()=>cache,keys:async()=>[]},fetch:()=>Promise.reject(Error('offline'))})
  function dispatch(name:string,request?:unknown){
   let result:Promise<unknown>|undefined
   const accept=(p:Promise<unknown>)=>{result=p}
   events.get(name)!({request,respondWith:accept,waitUntil:accept})
   return result
  }
  await dispatch('install');await dispatch('activate')
  expect(await dispatch('fetch',{url:scope,mode:'navigate',method:'GET'})).toBe(scope+'index.html')
  expect(await dispatch('fetch',{url:scope+'assets/client.js',mode:'cors',method:'GET'})).toBe(scope+'assets/client.js')
  expect(dispatch('fetch',{url:scope+'other',mode:'navigate',method:'GET'})).toBeUndefined()
  expect(dispatch('fetch',{url:scope+'assets/client.js',mode:'cors',method:'POST'})).toBeUndefined()
 })
})
