export default { id: 'home', world: 'home', name: 'The Belfry', build(w) { const A = w.ball([0, 0, 0], 9); w.start(A.at([40, 0], { yaw: 0 })); } };
