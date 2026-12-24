export const secret = { get: () => sessionStorage.getItem('refresh'), set: (v: string) => sessionStorage.setItem('refresh', v), remove: async () => sessionStorage.removeItem('refresh') };
