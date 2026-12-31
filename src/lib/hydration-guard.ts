/**
 * Works around a React bug that made pages rebuild themselves on slow
 * connections (error #418, "Hydration failed").
 *
 * Next.js sends the page's HTML first, then its data as many small inline
 * scripts that push onto `self.__next_f`. React starts hydrating as soon as
 * the first ones arrive. When it reaches an element whose data isn't there
 * yet it waits, and if the data lands during that wait it retries the element
 * without rewinding its place in the HTML: it compares the element with its
 * own first child, reports a mismatch and renders the whole page again.
 *
 * This script holds the data back until the HTML is fully parsed, so React
 * never has to wait halfway. The page is readable the whole time; only
 * hydration starts a little later. It runs in <head>, before any of the data,
 * and does nothing if Next.js stops using `__next_f`. Remove it once the
 * bundled React rewinds correctly; `e2e/slow-html.spec.ts` shows whether it does.
 */
export const HYDRATION_GUARD = `(function(){try{
var d=document,q=self.__next_f=self.__next_f||[],held=[],deliver=null;
if(d.readyState!=="loading")return;
Object.defineProperty(q,"push",{configurable:true,
get:function(){return function(row){return held.push(row)}},
set:function(next){deliver=next}});
d.addEventListener("readystatechange",function release(){
d.removeEventListener("readystatechange",release);
delete q.push;
if(deliver){q.push=deliver;held.forEach(function(row){deliver(row)})}
else Array.prototype.push.apply(q,held);
});
}catch(e){}})();`;
