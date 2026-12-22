import {summarize} from './metrics'
self.onmessage=e=>{self.postMessage(summarize(e.data))}
