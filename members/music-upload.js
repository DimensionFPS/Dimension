(() => {
  const MAX_BYTES = 30000000;

  async function checkFile(file) {
    if (!file || !/\.mp3$/i.test(file.name) || file.size < 4 || file.size > MAX_BYTES) {
      throw new Error('Choose one MP3 file up to 30 MB.');
    }
    const header = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    let offset = 0;
    if (header.length === 10 && header[0] === 73 && header[1] === 68 && header[2] === 51) {
      offset = 10 + header.slice(6).reduce((size, byte) => size * 128 + (byte & 127), 0);
      if (header[3] === 4 && header[5] & 16) offset += 10;
    }
    const data = new Uint8Array(await file.slice(offset, offset + 4096).arrayBuffer());
    for (let i = 0; i + 3 < data.length; i++) {
      const version = (data[i + 1] >> 3) & 3;
      const layer = (data[i + 1] >> 1) & 3;
      const bitrate = data[i + 2] >> 4;
      const sampleRate = (data[i + 2] >> 2) & 3;
      if (data[i] === 255 && (data[i + 1] & 224) === 224 && version !== 1 && layer === 1 &&
          bitrate > 0 && bitrate < 15 && sampleRate !== 3) return;
    }
    throw new Error('This file does not appear to contain MP3 audio.');
  }

  async function upload(client, file, progress) {
    await checkFile(file);
    if (!window.tus) throw new Error('The music uploader could not load. Refresh and try again.');
    const config = window.dimensionMembersConfig;
    const { data, error } = await client.auth.getSession();
    const session = data?.session;
    if (error || !session) throw new Error('Sign in again before uploading a track.');
    const origin = new URL(config.url);
    origin.hostname = origin.hostname.replace('.supabase.co', '.storage.supabase.co');
    const path = crypto.randomUUID() + '.mp3';

    return new Promise((resolve, reject) => {
      const options = {
        endpoint: new URL('/storage/v1/upload/resumable', origin).href,
        headers: { authorization: 'Bearer ' + session.access_token, apikey: config.publishableKey },
        metadata: { bucketName: 'dimension-tracks', objectName: path, contentType: 'audio/mpeg', cacheControl: '60' },
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        chunkSize: 6 * 1024 * 1024,
        retryDelays: [0, 1000, 3000, 5000, 10000],
        onProgress: (sent, total) => progress(Math.round(sent / total * 100)),
        onError: () => reject(new Error('Could not finish the upload. Choose the same file to resume.')),
        onSuccess: () => resolve(options.metadata.objectName)
      };
      const uploader = new window.tus.Upload(file, options);
      uploader.options.fingerprint = async () => ['dimension-mp3', origin.hostname, session.user.id, file.name, file.size, file.lastModified].join(':');
      uploader.findPreviousUploads().then(previous => {
        const saved = previous.find(item => item.metadata?.objectName);
        if (saved) {
          options.metadata.objectName = saved.metadata.objectName;
          uploader.resumeFromPreviousUpload(saved);
        }
        uploader.start();
      }).catch(() => reject(new Error('Could not start the upload. Try again.')));
    });
  }

  window.dimensionMusicUpload = { checkFile, upload };
})();
