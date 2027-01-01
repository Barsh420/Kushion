'use strict';
// Validation for catalogue records (TMDB titles added by hand).
const isId = s => /^(?:[1-9]\d{0,9})$/.test(String(s)) && ['number','string'].includes(typeof s);
function readRanges(ranges) {
  if (!Array.isArray(ranges) || !ranges.length || ranges.length>150) throw Error('Add between 1 and 150 season rows.');
  const seen = new Set();
  let total=0;
  return ranges.map(r => {
    const season=Number(r.season), first=Number(r.first), last=Number(r.last);
    if (!/^(0|[1-9]\d{0,3})$/.test(String(r.season)) || !isId(r.first) || !isId(r.last) ||
        first>last || last>9999) throw Error('Check season and episode numbers. The last episode must be at least the first.');
    if (seen.has(season)) throw Error('Use one row per season.');
    seen.add(season);
    if ((total+=last-first+1)>5000) throw Error('Add up to 5,000 episodes per series.');
    return {season, first, last};
  }).sort((a,b)=>a.season-b.season);
}
function cleanRecord(body) {
  if (!isId(body.tmdbId)) throw Error('Enter a numeric TMDB ID.');
  const tmdbId=Number(body.tmdbId);
  const tv=body.section==='tv';
  const poster=String(body.poster||'').trim().slice(0,500);
  if (poster && !/^https?:\/\/[^\s"'<>]+$/i.test(poster)) throw Error('Enter a valid poster URL.');
  return {
    web:true, tmdbId, section:tv?'tv':'movies',
    ranges:tv?readRanges(body.ranges):[],
    title:String(body.title||'').trim().slice(0,150) || ((tv?'Series':'Movie')+' #'+tmdbId),
    year: Number.isInteger(+body.year) && +body.year>1880 && +body.year<2100 ? +body.year : null,
    overview:String(body.overview||'').trim().slice(0,2500), poster, onlyMe:!!body.onlyMe
  };
}
module.exports={isId,readRanges,cleanRecord};
