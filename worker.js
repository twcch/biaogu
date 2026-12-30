import {analyze} from './analysis.js';
self.onmessage = ({data}) => self.postMessage(analyze(data));
