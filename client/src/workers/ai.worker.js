// Minimal AI worker stub.
// Preserves the message protocol while the old minimax/search bot is removed.
if (typeof self !== 'undefined') {
    self.onmessage = (event) => {
        const { requestId } = event.data || {};
        self.postMessage({ requestId, bestAction: null });
    };
}
