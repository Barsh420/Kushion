// Things Kushion's server expects from Node.
import {Buffer as B} from 'buffer';
import {platformFetch} from '../platform.js';
export const Buffer=B;
export const process={env:{KUSHION_DATA:'/data',KUSHION_CONFIG:'/data/config.json',KUSHION_NO_BROWSER:'1'},argv:[],pid:1,platform:'app',on(){},exit(){}};
export const fetch=platformFetch;
