// SECTION: GSAP LOADER
let gsapPromise = null;

export const loadGsap = () => {
  if (!gsapPromise) {
    gsapPromise = import('gsap')
      .then(m => m.default || m)
      .catch((err) => {
        gsapPromise = null;
        throw err;
      });
  }
  return gsapPromise;
};

export default loadGsap;
