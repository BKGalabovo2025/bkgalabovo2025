if (!self.define) {
  let e,
    s = {};
  const c = (c, a) => (
    (c = new URL(c + ".js", a).href),
    s[c] ||
      new Promise((s) => {
        if ("document" in self) {
          const e = document.createElement("script");
          ((e.src = c), (e.onload = s), document.head.appendChild(e));
        } else ((e = c), importScripts(c), s());
      }).then(() => {
        let e = s[c];
        if (!e) throw new Error(`Module ${c} didn’t register its module`);
        return e;
      })
  );
  self.define = (a, t) => {
    const i =
      e ||
      ("document" in self ? document.currentScript.src : "") ||
      location.href;
    if (s[i]) return;
    let n = {};
    const r = (e) => c(e, i),
      d = { module: { uri: i }, exports: n, require: r };
    s[i] = Promise.all(a.map((e) => d[e] || r(e))).then((e) => (t(...e), n));
  };
}
define(["./workbox-aa7e1c4c"], function (e) {
  "use strict";
  (importScripts(),
    self.skipWaiting(),
    e.clientsClaim(),
    e.precacheAndRoute(
      [
        { url: "/1-opt.webp", revision: "c7ec5c1639caa86824330f4a37ab5c00" },
        { url: "/1.png", revision: "cf10326c35a685365e429f0f14fca07d" },
        {
          url: "/_next/static/6yLpjkGoieiZK7eyZBimg/_buildManifest.js",
          revision: "43b64ffa5085f37f4fca16110e1bab98",
        },
        {
          url: "/_next/static/6yLpjkGoieiZK7eyZBimg/_ssgManifest.js",
          revision: "b6652df95db52feb4daf4eca35380933",
        },
        {
          url: "/_next/static/chunks/0e142730-9f3ee2acd630e8b6.js",
          revision: "9f3ee2acd630e8b6",
        },
        {
          url: "/_next/static/chunks/10072-0909028f5ef912ce.js",
          revision: "0909028f5ef912ce",
        },
        {
          url: "/_next/static/chunks/10106-ef8833abb2d37efd.js",
          revision: "ef8833abb2d37efd",
        },
        {
          url: "/_next/static/chunks/10435-dfd7951341cc6e56.js",
          revision: "dfd7951341cc6e56",
        },
        {
          url: "/_next/static/chunks/10756-d141c0966810169d.js",
          revision: "d141c0966810169d",
        },
        {
          url: "/_next/static/chunks/1112.04dc6445803a3541.js",
          revision: "04dc6445803a3541",
        },
        {
          url: "/_next/static/chunks/11334-03f98d73c35ed4f9.js",
          revision: "03f98d73c35ed4f9",
        },
        {
          url: "/_next/static/chunks/12366-9b764ddd0255a1ac.js",
          revision: "9b764ddd0255a1ac",
        },
        {
          url: "/_next/static/chunks/12606-0c55f394897e59f2.js",
          revision: "0c55f394897e59f2",
        },
        {
          url: "/_next/static/chunks/12796-ed0e7bb96f5576f5.js",
          revision: "ed0e7bb96f5576f5",
        },
        {
          url: "/_next/static/chunks/13659-9e375e0e33fae753.js",
          revision: "9e375e0e33fae753",
        },
        {
          url: "/_next/static/chunks/13855-6a2cc7e0e674063c.js",
          revision: "6a2cc7e0e674063c",
        },
        {
          url: "/_next/static/chunks/14319-fbe217a53cb58621.js",
          revision: "fbe217a53cb58621",
        },
        {
          url: "/_next/static/chunks/14447-6d570540fb2e9eff.js",
          revision: "6d570540fb2e9eff",
        },
        {
          url: "/_next/static/chunks/14573-da7066ac0c012f98.js",
          revision: "da7066ac0c012f98",
        },
        {
          url: "/_next/static/chunks/14596-aabc1590d268bf86.js",
          revision: "aabc1590d268bf86",
        },
        {
          url: "/_next/static/chunks/14610.cd34542e62f5dba6.js",
          revision: "cd34542e62f5dba6",
        },
        {
          url: "/_next/static/chunks/14712-a2b7f21396ab982a.js",
          revision: "a2b7f21396ab982a",
        },
        {
          url: "/_next/static/chunks/15405-952c283a75031086.js",
          revision: "952c283a75031086",
        },
        {
          url: "/_next/static/chunks/1544-982c2849d1d53b10.js",
          revision: "982c2849d1d53b10",
        },
        {
          url: "/_next/static/chunks/15847-6d974422e472de47.js",
          revision: "6d974422e472de47",
        },
        {
          url: "/_next/static/chunks/1587-4cf3dab7aa877c34.js",
          revision: "4cf3dab7aa877c34",
        },
        {
          url: "/_next/static/chunks/16173-3f7e47873f272172.js",
          revision: "3f7e47873f272172",
        },
        {
          url: "/_next/static/chunks/164f4fb6.c6bcba1fe8be5cf9.js",
          revision: "c6bcba1fe8be5cf9",
        },
        {
          url: "/_next/static/chunks/16537-708ed365b6d3c6ea.js",
          revision: "708ed365b6d3c6ea",
        },
        {
          url: "/_next/static/chunks/16791-2c2403024af360b7.js",
          revision: "2c2403024af360b7",
        },
        {
          url: "/_next/static/chunks/1720-a96c92255affd4ba.js",
          revision: "a96c92255affd4ba",
        },
        {
          url: "/_next/static/chunks/18070-6774332ef99eedf9.js",
          revision: "6774332ef99eedf9",
        },
        {
          url: "/_next/static/chunks/18246-257c60cab451ece3.js",
          revision: "257c60cab451ece3",
        },
        {
          url: "/_next/static/chunks/18409-69d43d64e77d59fa.js",
          revision: "69d43d64e77d59fa",
        },
        {
          url: "/_next/static/chunks/18430-db17639de07aaf77.js",
          revision: "db17639de07aaf77",
        },
        {
          url: "/_next/static/chunks/18436-7aad11e6770fb342.js",
          revision: "7aad11e6770fb342",
        },
        {
          url: "/_next/static/chunks/19686-e3d9c14f6414c55b.js",
          revision: "e3d9c14f6414c55b",
        },
        {
          url: "/_next/static/chunks/20236-b8938c214eedbb3e.js",
          revision: "b8938c214eedbb3e",
        },
        {
          url: "/_next/static/chunks/20345-df27e717dcde2fde.js",
          revision: "df27e717dcde2fde",
        },
        {
          url: "/_next/static/chunks/20578-9e4177b353e5b5a3.js",
          revision: "9e4177b353e5b5a3",
        },
        {
          url: "/_next/static/chunks/20984.fe6aa88dc6302732.js",
          revision: "fe6aa88dc6302732",
        },
        {
          url: "/_next/static/chunks/21132-cfdef9a53eccff53.js",
          revision: "cfdef9a53eccff53",
        },
        {
          url: "/_next/static/chunks/21247-852c952c8187d20f.js",
          revision: "852c952c8187d20f",
        },
        {
          url: "/_next/static/chunks/22105-6982e568ff75b2fb.js",
          revision: "6982e568ff75b2fb",
        },
        {
          url: "/_next/static/chunks/22266-aba1976a63bef192.js",
          revision: "aba1976a63bef192",
        },
        {
          url: "/_next/static/chunks/22328.b0ae17e41f8d0623.js",
          revision: "b0ae17e41f8d0623",
        },
        {
          url: "/_next/static/chunks/2242-d7d93f0e27d3a938.js",
          revision: "d7d93f0e27d3a938",
        },
        {
          url: "/_next/static/chunks/2293-45cb0304664c31e9.js",
          revision: "45cb0304664c31e9",
        },
        {
          url: "/_next/static/chunks/22943.713c321cf12dd46e.js",
          revision: "713c321cf12dd46e",
        },
        {
          url: "/_next/static/chunks/23020-b9ac915cf8a58b38.js",
          revision: "b9ac915cf8a58b38",
        },
        {
          url: "/_next/static/chunks/23226-3cb0606b244b1b24.js",
          revision: "3cb0606b244b1b24",
        },
        {
          url: "/_next/static/chunks/23369-38d5a10046f28931.js",
          revision: "38d5a10046f28931",
        },
        {
          url: "/_next/static/chunks/23615-7a70ffef4ecc5b6a.js",
          revision: "7a70ffef4ecc5b6a",
        },
        {
          url: "/_next/static/chunks/23817-1b80717c92111f4a.js",
          revision: "1b80717c92111f4a",
        },
        {
          url: "/_next/static/chunks/24039-25bbf77965402e61.js",
          revision: "25bbf77965402e61",
        },
        {
          url: "/_next/static/chunks/25478.2943927e6ababe11.js",
          revision: "2943927e6ababe11",
        },
        {
          url: "/_next/static/chunks/25490-f4ad11b3c3d88afb.js",
          revision: "f4ad11b3c3d88afb",
        },
        {
          url: "/_next/static/chunks/25633-3de8e578d9c50822.js",
          revision: "3de8e578d9c50822",
        },
        {
          url: "/_next/static/chunks/2580.001b5dc2b15e1832.js",
          revision: "001b5dc2b15e1832",
        },
        {
          url: "/_next/static/chunks/26096-8f2d92a0bb381faf.js",
          revision: "8f2d92a0bb381faf",
        },
        {
          url: "/_next/static/chunks/26822-75f9dfb5725145d9.js",
          revision: "75f9dfb5725145d9",
        },
        {
          url: "/_next/static/chunks/27321-447878de9c0c5bc5.js",
          revision: "447878de9c0c5bc5",
        },
        {
          url: "/_next/static/chunks/27375-ded4d087e73688c9.js",
          revision: "ded4d087e73688c9",
        },
        {
          url: "/_next/static/chunks/27398.dedb87b67d2b9c48.js",
          revision: "dedb87b67d2b9c48",
        },
        {
          url: "/_next/static/chunks/27416-f75f6a71e382adb9.js",
          revision: "f75f6a71e382adb9",
        },
        {
          url: "/_next/static/chunks/27545.7a9b0d3eec3ecbac.js",
          revision: "7a9b0d3eec3ecbac",
        },
        {
          url: "/_next/static/chunks/27818-2b1f1f353bc3fa0f.js",
          revision: "2b1f1f353bc3fa0f",
        },
        {
          url: "/_next/static/chunks/27930-7dd777c29f343f4c.js",
          revision: "7dd777c29f343f4c",
        },
        {
          url: "/_next/static/chunks/27953.2258d31fddec68c9.js",
          revision: "2258d31fddec68c9",
        },
        {
          url: "/_next/static/chunks/280273a7.92af1d258855914a.js",
          revision: "92af1d258855914a",
        },
        {
          url: "/_next/static/chunks/28051-8c537c952f036a0a.js",
          revision: "8c537c952f036a0a",
        },
        {
          url: "/_next/static/chunks/28591.6d0833690516e76d.js",
          revision: "6d0833690516e76d",
        },
        {
          url: "/_next/static/chunks/28716-6c7aa025a6341250.js",
          revision: "6c7aa025a6341250",
        },
        {
          url: "/_next/static/chunks/2926.e5279bb939176185.js",
          revision: "e5279bb939176185",
        },
        {
          url: "/_next/static/chunks/29646-c9c266eb357c30b0.js",
          revision: "c9c266eb357c30b0",
        },
        {
          url: "/_next/static/chunks/30220-1e8663c19c733dc1.js",
          revision: "1e8663c19c733dc1",
        },
        {
          url: "/_next/static/chunks/30578-c886af369e18c38d.js",
          revision: "c886af369e18c38d",
        },
        {
          url: "/_next/static/chunks/30630-c071d3fa0abdf934.js",
          revision: "c071d3fa0abdf934",
        },
        {
          url: "/_next/static/chunks/30809.e63437687efe94f8.js",
          revision: "e63437687efe94f8",
        },
        {
          url: "/_next/static/chunks/3097.4304f2aa904c5b78.js",
          revision: "4304f2aa904c5b78",
        },
        {
          url: "/_next/static/chunks/30990-ea5d3cf5a51416aa.js",
          revision: "ea5d3cf5a51416aa",
        },
        {
          url: "/_next/static/chunks/31181.ad3bbd513b1e6f8c.js",
          revision: "ad3bbd513b1e6f8c",
        },
        {
          url: "/_next/static/chunks/32348-053eefe4509b3a66.js",
          revision: "053eefe4509b3a66",
        },
        {
          url: "/_next/static/chunks/32422-d87a247d13213aa0.js",
          revision: "d87a247d13213aa0",
        },
        {
          url: "/_next/static/chunks/32821-f4485b933c24166b.js",
          revision: "f4485b933c24166b",
        },
        {
          url: "/_next/static/chunks/33071-93bf72604eb61a41.js",
          revision: "93bf72604eb61a41",
        },
        {
          url: "/_next/static/chunks/33078.43f6bdd58767bcc3.js",
          revision: "43f6bdd58767bcc3",
        },
        {
          url: "/_next/static/chunks/34462-3b618ba7ad61c05d.js",
          revision: "3b618ba7ad61c05d",
        },
        {
          url: "/_next/static/chunks/34678.6aeb3d338f213480.js",
          revision: "6aeb3d338f213480",
        },
        {
          url: "/_next/static/chunks/34710.502148b1e867fe92.js",
          revision: "502148b1e867fe92",
        },
        {
          url: "/_next/static/chunks/34932-5bafcb5f11b212fd.js",
          revision: "5bafcb5f11b212fd",
        },
        {
          url: "/_next/static/chunks/35618.6ad32a435de11471.js",
          revision: "6ad32a435de11471",
        },
        {
          url: "/_next/static/chunks/35813-ee8c2e25581cb9b1.js",
          revision: "ee8c2e25581cb9b1",
        },
        {
          url: "/_next/static/chunks/36006-e5d9ec1d1b2ccb2c.js",
          revision: "e5d9ec1d1b2ccb2c",
        },
        {
          url: "/_next/static/chunks/36017-571f134982f1b210.js",
          revision: "571f134982f1b210",
        },
        {
          url: "/_next/static/chunks/36110-201ff677ab5f36f4.js",
          revision: "201ff677ab5f36f4",
        },
        {
          url: "/_next/static/chunks/36378.2f12d1c2c357d3ff.js",
          revision: "2f12d1c2c357d3ff",
        },
        {
          url: "/_next/static/chunks/367-bb7dd71dfc6d642a.js",
          revision: "bb7dd71dfc6d642a",
        },
        {
          url: "/_next/static/chunks/37007-55ceec436777caad.js",
          revision: "55ceec436777caad",
        },
        {
          url: "/_next/static/chunks/37249-60b3cae202db2acb.js",
          revision: "60b3cae202db2acb",
        },
        {
          url: "/_next/static/chunks/37379-a65869c04f40096c.js",
          revision: "a65869c04f40096c",
        },
        {
          url: "/_next/static/chunks/37406.c82686712d5e7a22.js",
          revision: "c82686712d5e7a22",
        },
        {
          url: "/_next/static/chunks/37431-c0366985cdbe0007.js",
          revision: "c0366985cdbe0007",
        },
        {
          url: "/_next/static/chunks/3753-90f4247f40711659.js",
          revision: "90f4247f40711659",
        },
        {
          url: "/_next/static/chunks/3768-617b3666a1df506e.js",
          revision: "617b3666a1df506e",
        },
        {
          url: "/_next/static/chunks/38148.22431746d36e26b9.js",
          revision: "22431746d36e26b9",
        },
        {
          url: "/_next/static/chunks/38172-bc15177f156de215.js",
          revision: "bc15177f156de215",
        },
        {
          url: "/_next/static/chunks/38437-beaa0491f1426733.js",
          revision: "beaa0491f1426733",
        },
        {
          url: "/_next/static/chunks/38695.c5aa47c71ca2e23e.js",
          revision: "c5aa47c71ca2e23e",
        },
        {
          url: "/_next/static/chunks/3876-545c0184728139d8.js",
          revision: "545c0184728139d8",
        },
        {
          url: "/_next/static/chunks/38838-c4110e02b3a77c7c.js",
          revision: "c4110e02b3a77c7c",
        },
        {
          url: "/_next/static/chunks/38845-994db0d68b15675c.js",
          revision: "994db0d68b15675c",
        },
        {
          url: "/_next/static/chunks/38938-b91e1e3c94cf46d6.js",
          revision: "b91e1e3c94cf46d6",
        },
        {
          url: "/_next/static/chunks/3899.d4d0ae202f418161.js",
          revision: "d4d0ae202f418161",
        },
        {
          url: "/_next/static/chunks/39338-c9727866a5de2b57.js",
          revision: "c9727866a5de2b57",
        },
        {
          url: "/_next/static/chunks/39339-d94cf7ccffa437a1.js",
          revision: "d94cf7ccffa437a1",
        },
        {
          url: "/_next/static/chunks/39469-6c210e2ae8070444.js",
          revision: "6c210e2ae8070444",
        },
        {
          url: "/_next/static/chunks/39506.16eb0fd4d9875202.js",
          revision: "16eb0fd4d9875202",
        },
        {
          url: "/_next/static/chunks/3959.f9cd76f4d99d1566.js",
          revision: "f9cd76f4d99d1566",
        },
        {
          url: "/_next/static/chunks/39679.dbf3037828f8ffe6.js",
          revision: "dbf3037828f8ffe6",
        },
        {
          url: "/_next/static/chunks/40507-37e14322a469327c.js",
          revision: "37e14322a469327c",
        },
        {
          url: "/_next/static/chunks/40573-8fdee6053754417e.js",
          revision: "8fdee6053754417e",
        },
        {
          url: "/_next/static/chunks/40713.4ab76c90f232a48f.js",
          revision: "4ab76c90f232a48f",
        },
        {
          url: "/_next/static/chunks/40942-4c71d89d1c422274.js",
          revision: "4c71d89d1c422274",
        },
        {
          url: "/_next/static/chunks/41371-5c50ac429951508a.js",
          revision: "5c50ac429951508a",
        },
        {
          url: "/_next/static/chunks/4166-5c77a1981292dd34.js",
          revision: "5c77a1981292dd34",
        },
        {
          url: "/_next/static/chunks/41671-455a2b29d05a5a35.js",
          revision: "455a2b29d05a5a35",
        },
        {
          url: "/_next/static/chunks/41965-57ad851e97b9e7f3.js",
          revision: "57ad851e97b9e7f3",
        },
        {
          url: "/_next/static/chunks/41966.5f0f05503668f785.js",
          revision: "5f0f05503668f785",
        },
        {
          url: "/_next/static/chunks/42243-d4d8cd6bc06f514d.js",
          revision: "d4d8cd6bc06f514d",
        },
        {
          url: "/_next/static/chunks/42418-96de0554f94c0c35.js",
          revision: "96de0554f94c0c35",
        },
        {
          url: "/_next/static/chunks/42529-2f9f126eda904c52.js",
          revision: "2f9f126eda904c52",
        },
        {
          url: "/_next/static/chunks/42675-d40c2f9c4ceb1c7a.js",
          revision: "d40c2f9c4ceb1c7a",
        },
        {
          url: "/_next/static/chunks/42683-4662272b66452357.js",
          revision: "4662272b66452357",
        },
        {
          url: "/_next/static/chunks/43405-345d7a124ce3f4d2.js",
          revision: "345d7a124ce3f4d2",
        },
        {
          url: "/_next/static/chunks/43567-bfafa0dd4bfc9448.js",
          revision: "bfafa0dd4bfc9448",
        },
        {
          url: "/_next/static/chunks/43628.21a4553383f72157.js",
          revision: "21a4553383f72157",
        },
        {
          url: "/_next/static/chunks/43813-c7ea116fd680f4d7.js",
          revision: "c7ea116fd680f4d7",
        },
        {
          url: "/_next/static/chunks/44052-4c5a43b09ce623ab.js",
          revision: "4c5a43b09ce623ab",
        },
        {
          url: "/_next/static/chunks/44479-ab510151bcebe881.js",
          revision: "ab510151bcebe881",
        },
        {
          url: "/_next/static/chunks/44758-0cb16de3ff51909a.js",
          revision: "0cb16de3ff51909a",
        },
        {
          url: "/_next/static/chunks/45191.5a951e0393ff51a9.js",
          revision: "5a951e0393ff51a9",
        },
        {
          url: "/_next/static/chunks/45687.9fbcd13c6cf0e765.js",
          revision: "9fbcd13c6cf0e765",
        },
        {
          url: "/_next/static/chunks/46142.75a00ad0b9e203ea.js",
          revision: "75a00ad0b9e203ea",
        },
        {
          url: "/_next/static/chunks/46224-2e17dc2339a67560.js",
          revision: "2e17dc2339a67560",
        },
        {
          url: "/_next/static/chunks/46863-81dd55fbca5dc9c3.js",
          revision: "81dd55fbca5dc9c3",
        },
        {
          url: "/_next/static/chunks/4725.0aa8eedda126462e.js",
          revision: "0aa8eedda126462e",
        },
        {
          url: "/_next/static/chunks/47387.c0457300cc6bc3f3.js",
          revision: "c0457300cc6bc3f3",
        },
        {
          url: "/_next/static/chunks/47441-e9f26ee15efda399.js",
          revision: "e9f26ee15efda399",
        },
        {
          url: "/_next/static/chunks/48007.a2040c7a49ae540f.js",
          revision: "a2040c7a49ae540f",
        },
        {
          url: "/_next/static/chunks/48201-28a062b646fbe105.js",
          revision: "28a062b646fbe105",
        },
        {
          url: "/_next/static/chunks/48401-76a0aabe8e12c132.js",
          revision: "76a0aabe8e12c132",
        },
        {
          url: "/_next/static/chunks/48848-0c5a9ea6521c2c22.js",
          revision: "0c5a9ea6521c2c22",
        },
        {
          url: "/_next/static/chunks/48892-6ace2c0e61c3f393.js",
          revision: "6ace2c0e61c3f393",
        },
        {
          url: "/_next/static/chunks/48934.632bf1976d6546a8.js",
          revision: "632bf1976d6546a8",
        },
        {
          url: "/_next/static/chunks/49239.a00ac00e0779da3d.js",
          revision: "a00ac00e0779da3d",
        },
        {
          url: "/_next/static/chunks/49256.57843198d18ad633.js",
          revision: "57843198d18ad633",
        },
        {
          url: "/_next/static/chunks/49304-f2b7579ededd7e80.js",
          revision: "f2b7579ededd7e80",
        },
        {
          url: "/_next/static/chunks/4932-1cedeaf6071c2568.js",
          revision: "1cedeaf6071c2568",
        },
        {
          url: "/_next/static/chunks/49579-a86d12ff3301d5fc.js",
          revision: "a86d12ff3301d5fc",
        },
        {
          url: "/_next/static/chunks/49913-3c2c8bc953ff4970.js",
          revision: "3c2c8bc953ff4970",
        },
        {
          url: "/_next/static/chunks/4bd1b696-9ce25231cbb0ecf2.js",
          revision: "9ce25231cbb0ecf2",
        },
        {
          url: "/_next/static/chunks/50364-b8bb25437909f958.js",
          revision: "b8bb25437909f958",
        },
        {
          url: "/_next/static/chunks/50767.358dc9575bf49c54.js",
          revision: "358dc9575bf49c54",
        },
        {
          url: "/_next/static/chunks/50798-99ba3af46532060a.js",
          revision: "99ba3af46532060a",
        },
        {
          url: "/_next/static/chunks/5094-53d8793c5e5e5850.js",
          revision: "53d8793c5e5e5850",
        },
        {
          url: "/_next/static/chunks/50941-3fae537afead55be.js",
          revision: "3fae537afead55be",
        },
        {
          url: "/_next/static/chunks/51045.c3a7c796cfe652c7.js",
          revision: "c3a7c796cfe652c7",
        },
        {
          url: "/_next/static/chunks/51275.f37f86b59f3d8481.js",
          revision: "f37f86b59f3d8481",
        },
        {
          url: "/_next/static/chunks/51641-f950be39189c8401.js",
          revision: "f950be39189c8401",
        },
        {
          url: "/_next/static/chunks/51689-b1d6590f0d9416df.js",
          revision: "b1d6590f0d9416df",
        },
        {
          url: "/_next/static/chunks/52120-19cbf71babf80011.js",
          revision: "19cbf71babf80011",
        },
        {
          url: "/_next/static/chunks/53049.01414ad2ed623164.js",
          revision: "01414ad2ed623164",
        },
        {
          url: "/_next/static/chunks/53513-7277581d144b9b68.js",
          revision: "7277581d144b9b68",
        },
        {
          url: "/_next/static/chunks/53623.21ef785d4e04664e.js",
          revision: "21ef785d4e04664e",
        },
        {
          url: "/_next/static/chunks/53956-fbab594a59e7dc9f.js",
          revision: "fbab594a59e7dc9f",
        },
        {
          url: "/_next/static/chunks/54114-724f1ce70d8907f3.js",
          revision: "724f1ce70d8907f3",
        },
        {
          url: "/_next/static/chunks/54233.6539f62be31ad822.js",
          revision: "6539f62be31ad822",
        },
        {
          url: "/_next/static/chunks/54453.ac3bafa9a4be4f94.js",
          revision: "ac3bafa9a4be4f94",
        },
        {
          url: "/_next/static/chunks/54635-79946807fdf9dc85.js",
          revision: "79946807fdf9dc85",
        },
        {
          url: "/_next/static/chunks/55009-b38256d2677b1f38.js",
          revision: "b38256d2677b1f38",
        },
        {
          url: "/_next/static/chunks/5576-8f413ddcf28551fb.js",
          revision: "8f413ddcf28551fb",
        },
        {
          url: "/_next/static/chunks/55841-afcdb8dffca04530.js",
          revision: "afcdb8dffca04530",
        },
        {
          url: "/_next/static/chunks/55902.3a5508663a8b9dab.js",
          revision: "3a5508663a8b9dab",
        },
        {
          url: "/_next/static/chunks/55978.eddcf6f3be75777b.js",
          revision: "eddcf6f3be75777b",
        },
        {
          url: "/_next/static/chunks/56234-1c39606172669a20.js",
          revision: "1c39606172669a20",
        },
        {
          url: "/_next/static/chunks/56537-06e448b9db5b9497.js",
          revision: "06e448b9db5b9497",
        },
        {
          url: "/_next/static/chunks/56910-bd9f6064b9d32655.js",
          revision: "bd9f6064b9d32655",
        },
        {
          url: "/_next/static/chunks/57214-0c92f152123686d9.js",
          revision: "0c92f152123686d9",
        },
        {
          url: "/_next/static/chunks/57248.38373aaf89377144.js",
          revision: "38373aaf89377144",
        },
        {
          url: "/_next/static/chunks/57465.02f5d4247895722f.js",
          revision: "02f5d4247895722f",
        },
        {
          url: "/_next/static/chunks/57702.3aa785f688450787.js",
          revision: "3aa785f688450787",
        },
        {
          url: "/_next/static/chunks/57764-13c78b72c609cec5.js",
          revision: "13c78b72c609cec5",
        },
        {
          url: "/_next/static/chunks/57793-7c335ffb60ad068c.js",
          revision: "7c335ffb60ad068c",
        },
        {
          url: "/_next/static/chunks/57919.60b12f2d0190a927.js",
          revision: "60b12f2d0190a927",
        },
        {
          url: "/_next/static/chunks/58038-57c2d2d7e06b42b6.js",
          revision: "57c2d2d7e06b42b6",
        },
        {
          url: "/_next/static/chunks/58324-86fc069cf46d357d.js",
          revision: "86fc069cf46d357d",
        },
        {
          url: "/_next/static/chunks/58438-df451c5115d545be.js",
          revision: "df451c5115d545be",
        },
        {
          url: "/_next/static/chunks/58928-ba3f8958e63b1b8e.js",
          revision: "ba3f8958e63b1b8e",
        },
        {
          url: "/_next/static/chunks/59080.695fcd6eccab2dde.js",
          revision: "695fcd6eccab2dde",
        },
        {
          url: "/_next/static/chunks/59310-d4f82e8efae456b0.js",
          revision: "d4f82e8efae456b0",
        },
        {
          url: "/_next/static/chunks/59655-d8645df64b3b86b3.js",
          revision: "d8645df64b3b86b3",
        },
        {
          url: "/_next/static/chunks/59960-0bc52f9955cc091f.js",
          revision: "0bc52f9955cc091f",
        },
        {
          url: "/_next/static/chunks/59997-6a3cbdb5c1636481.js",
          revision: "6a3cbdb5c1636481",
        },
        {
          url: "/_next/static/chunks/61302-3b59ce1e0058ff2c.js",
          revision: "3b59ce1e0058ff2c",
        },
        {
          url: "/_next/static/chunks/61310-0ae8f5048868cfb7.js",
          revision: "0ae8f5048868cfb7",
        },
        {
          url: "/_next/static/chunks/62034-e6af8c29af29e7ac.js",
          revision: "e6af8c29af29e7ac",
        },
        {
          url: "/_next/static/chunks/6219-640f85ab3e125a76.js",
          revision: "640f85ab3e125a76",
        },
        {
          url: "/_next/static/chunks/62404-df6359904ccd2f14.js",
          revision: "df6359904ccd2f14",
        },
        {
          url: "/_next/static/chunks/62529-d4f1cb42292e2211.js",
          revision: "d4f1cb42292e2211",
        },
        {
          url: "/_next/static/chunks/63005-e00555393075c4a2.js",
          revision: "e00555393075c4a2",
        },
        {
          url: "/_next/static/chunks/63094.fc7744b33885eb2e.js",
          revision: "fc7744b33885eb2e",
        },
        {
          url: "/_next/static/chunks/63425-bb5923bd77d58efc.js",
          revision: "bb5923bd77d58efc",
        },
        {
          url: "/_next/static/chunks/63963.ca566def285e40ac.js",
          revision: "ca566def285e40ac",
        },
        {
          url: "/_next/static/chunks/6416-35e9ca3eeb5df0af.js",
          revision: "35e9ca3eeb5df0af",
        },
        {
          url: "/_next/static/chunks/64162-0ddf8e8c085876b6.js",
          revision: "0ddf8e8c085876b6",
        },
        {
          url: "/_next/static/chunks/64823-8c4d1b7c51409401.js",
          revision: "8c4d1b7c51409401",
        },
        {
          url: "/_next/static/chunks/65369-0e3f31d8c3f78d8f.js",
          revision: "0e3f31d8c3f78d8f",
        },
        {
          url: "/_next/static/chunks/65880-bedc357574aaeb0b.js",
          revision: "bedc357574aaeb0b",
        },
        {
          url: "/_next/static/chunks/66482.578a77adb9717421.js",
          revision: "578a77adb9717421",
        },
        {
          url: "/_next/static/chunks/66609-3fe053c506ab4758.js",
          revision: "3fe053c506ab4758",
        },
        {
          url: "/_next/static/chunks/67059-7995cc0abe75d615.js",
          revision: "7995cc0abe75d615",
        },
        {
          url: "/_next/static/chunks/67187-bce6e4aafc8bd21d.js",
          revision: "bce6e4aafc8bd21d",
        },
        {
          url: "/_next/static/chunks/6764-43a6e157d19a51e2.js",
          revision: "43a6e157d19a51e2",
        },
        {
          url: "/_next/static/chunks/67719-e025011d61f8c8dd.js",
          revision: "e025011d61f8c8dd",
        },
        {
          url: "/_next/static/chunks/67820-d0c974dafcaedcee.js",
          revision: "d0c974dafcaedcee",
        },
        {
          url: "/_next/static/chunks/67991-942183f8afee40ee.js",
          revision: "942183f8afee40ee",
        },
        {
          url: "/_next/static/chunks/68022-0222027c9f75d5e1.js",
          revision: "0222027c9f75d5e1",
        },
        {
          url: "/_next/static/chunks/68064-69094ff210b79f9b.js",
          revision: "69094ff210b79f9b",
        },
        {
          url: "/_next/static/chunks/68460.77dede590403502c.js",
          revision: "77dede590403502c",
        },
        {
          url: "/_next/static/chunks/68478.dbea2f5e42621189.js",
          revision: "dbea2f5e42621189",
        },
        {
          url: "/_next/static/chunks/69107-40a608b1354dd0fe.js",
          revision: "40a608b1354dd0fe",
        },
        {
          url: "/_next/static/chunks/69332-844dd9061c46cfcc.js",
          revision: "844dd9061c46cfcc",
        },
        {
          url: "/_next/static/chunks/69581-8bcb9386c110d063.js",
          revision: "8bcb9386c110d063",
        },
        {
          url: "/_next/static/chunks/69844-3371cac11dfde6ad.js",
          revision: "3371cac11dfde6ad",
        },
        {
          url: "/_next/static/chunks/69850-93d2bdab7a7e9e4c.js",
          revision: "93d2bdab7a7e9e4c",
        },
        {
          url: "/_next/static/chunks/6edf0643.ae2ed1ef302bd71a.js",
          revision: "ae2ed1ef302bd71a",
        },
        {
          url: "/_next/static/chunks/70306-40253d4b8797c099.js",
          revision: "40253d4b8797c099",
        },
        {
          url: "/_next/static/chunks/71179-bfc5ebdcb738cc2d.js",
          revision: "bfc5ebdcb738cc2d",
        },
        {
          url: "/_next/static/chunks/711f8d0a-4732d68e0d8007b9.js",
          revision: "4732d68e0d8007b9",
        },
        {
          url: "/_next/static/chunks/71699-a5a317e7fe324961.js",
          revision: "a5a317e7fe324961",
        },
        {
          url: "/_next/static/chunks/71827-beb4d22dcba60555.js",
          revision: "beb4d22dcba60555",
        },
        {
          url: "/_next/static/chunks/71985-4d9300415a67dac0.js",
          revision: "4d9300415a67dac0",
        },
        {
          url: "/_next/static/chunks/72353-692c78244bfd3a23.js",
          revision: "692c78244bfd3a23",
        },
        {
          url: "/_next/static/chunks/72513-2c2055b4324ce49a.js",
          revision: "2c2055b4324ce49a",
        },
        {
          url: "/_next/static/chunks/72726-0309c30b09e7eff2.js",
          revision: "0309c30b09e7eff2",
        },
        {
          url: "/_next/static/chunks/72767.15746411d069ec39.js",
          revision: "15746411d069ec39",
        },
        {
          url: "/_next/static/chunks/72894-c87ac3aeed1290b4.js",
          revision: "c87ac3aeed1290b4",
        },
        {
          url: "/_next/static/chunks/72904-4ce4a11a063f84a8.js",
          revision: "4ce4a11a063f84a8",
        },
        {
          url: "/_next/static/chunks/72974-9c204f57296f5fc5.js",
          revision: "9c204f57296f5fc5",
        },
        {
          url: "/_next/static/chunks/73312.c0bd54ec20e1478a.js",
          revision: "c0bd54ec20e1478a",
        },
        {
          url: "/_next/static/chunks/73474-ce8aebc8aaca05fa.js",
          revision: "ce8aebc8aaca05fa",
        },
        {
          url: "/_next/static/chunks/73777-ab057a0fc535e4a3.js",
          revision: "ab057a0fc535e4a3",
        },
        {
          url: "/_next/static/chunks/74022-f950be39189c8401.js",
          revision: "f950be39189c8401",
        },
        {
          url: "/_next/static/chunks/74061.a3b3abf9ea7fe58f.js",
          revision: "a3b3abf9ea7fe58f",
        },
        {
          url: "/_next/static/chunks/74062-e405be1c3222e60c.js",
          revision: "e405be1c3222e60c",
        },
        {
          url: "/_next/static/chunks/74185-f9828bd00f43a2c6.js",
          revision: "f9828bd00f43a2c6",
        },
        {
          url: "/_next/static/chunks/74257-490516ca702dc090.js",
          revision: "490516ca702dc090",
        },
        {
          url: "/_next/static/chunks/74330-50701e84b455e908.js",
          revision: "50701e84b455e908",
        },
        {
          url: "/_next/static/chunks/74504-7df705ccac40fe43.js",
          revision: "7df705ccac40fe43",
        },
        {
          url: "/_next/static/chunks/74591-6b01be94c339fc64.js",
          revision: "6b01be94c339fc64",
        },
        {
          url: "/_next/static/chunks/75014-0c10fcb968005187.js",
          revision: "0c10fcb968005187",
        },
        {
          url: "/_next/static/chunks/75427.34673d9edd7a2f2e.js",
          revision: "34673d9edd7a2f2e",
        },
        {
          url: "/_next/static/chunks/75543-50463a28d546b880.js",
          revision: "50463a28d546b880",
        },
        {
          url: "/_next/static/chunks/75786.5bde30f1e0cd3aa5.js",
          revision: "5bde30f1e0cd3aa5",
        },
        {
          url: "/_next/static/chunks/75909-653dbd2316c1f59e.js",
          revision: "653dbd2316c1f59e",
        },
        {
          url: "/_next/static/chunks/768.870f7a26a00b2a39.js",
          revision: "870f7a26a00b2a39",
        },
        {
          url: "/_next/static/chunks/76942-a1aefa41b03f63db.js",
          revision: "a1aefa41b03f63db",
        },
        {
          url: "/_next/static/chunks/76952.9b3a18a5a76f9495.js",
          revision: "9b3a18a5a76f9495",
        },
        {
          url: "/_next/static/chunks/77618-1c2c95bbe59842eb.js",
          revision: "1c2c95bbe59842eb",
        },
        {
          url: "/_next/static/chunks/78079.f23fbf4535cf3a46.js",
          revision: "f23fbf4535cf3a46",
        },
        {
          url: "/_next/static/chunks/78407-2b0aa86de0d149bf.js",
          revision: "2b0aa86de0d149bf",
        },
        {
          url: "/_next/static/chunks/78974-961844c5eca7c142.js",
          revision: "961844c5eca7c142",
        },
        {
          url: "/_next/static/chunks/79366-0a30e25bc0b3df05.js",
          revision: "0a30e25bc0b3df05",
        },
        {
          url: "/_next/static/chunks/79586-465992580c608007.js",
          revision: "465992580c608007",
        },
        {
          url: "/_next/static/chunks/7971.25adfc9e23a6171e.js",
          revision: "25adfc9e23a6171e",
        },
        {
          url: "/_next/static/chunks/80344.b694623a46d3b9cd.js",
          revision: "b694623a46d3b9cd",
        },
        {
          url: "/_next/static/chunks/80501-8f24b850778c612d.js",
          revision: "8f24b850778c612d",
        },
        {
          url: "/_next/static/chunks/81472-aeeeacb3e8d137b3.js",
          revision: "aeeeacb3e8d137b3",
        },
        {
          url: "/_next/static/chunks/81736-09fc9e191ca15d45.js",
          revision: "09fc9e191ca15d45",
        },
        {
          url: "/_next/static/chunks/8201-8f569015505e590e.js",
          revision: "8f569015505e590e",
        },
        {
          url: "/_next/static/chunks/82158-e881f1bdf9b33b40.js",
          revision: "e881f1bdf9b33b40",
        },
        {
          url: "/_next/static/chunks/82386-ed429e0ab4e0c986.js",
          revision: "ed429e0ab4e0c986",
        },
        {
          url: "/_next/static/chunks/82604-b48c8d11081400fb.js",
          revision: "b48c8d11081400fb",
        },
        {
          url: "/_next/static/chunks/82644-2eeb00662f60d1a0.js",
          revision: "2eeb00662f60d1a0",
        },
        {
          url: "/_next/static/chunks/82774-345ca4f162e48b08.js",
          revision: "345ca4f162e48b08",
        },
        {
          url: "/_next/static/chunks/82797-abdcec2f84ee7a4d.js",
          revision: "abdcec2f84ee7a4d",
        },
        {
          url: "/_next/static/chunks/82976.a6b3d7e8b552d05a.js",
          revision: "a6b3d7e8b552d05a",
        },
        {
          url: "/_next/static/chunks/82985.04aae6417c5b9d2e.js",
          revision: "04aae6417c5b9d2e",
        },
        {
          url: "/_next/static/chunks/83127-40bb12f6989bc311.js",
          revision: "40bb12f6989bc311",
        },
        {
          url: "/_next/static/chunks/84286.f9c30afab5e7d3d4.js",
          revision: "f9c30afab5e7d3d4",
        },
        {
          url: "/_next/static/chunks/84401-bc3f3c4aa3c6e269.js",
          revision: "bc3f3c4aa3c6e269",
        },
        {
          url: "/_next/static/chunks/8464-f7156827b23cf227.js",
          revision: "f7156827b23cf227",
        },
        {
          url: "/_next/static/chunks/84912-a6fa14b8b93289e5.js",
          revision: "a6fa14b8b93289e5",
        },
        {
          url: "/_next/static/chunks/84952-9ec49c3b3e76b7e3.js",
          revision: "9ec49c3b3e76b7e3",
        },
        {
          url: "/_next/static/chunks/8597-189d85a7e042fcce.js",
          revision: "189d85a7e042fcce",
        },
        {
          url: "/_next/static/chunks/86088-a4b04fbb4d7fe4ec.js",
          revision: "a4b04fbb4d7fe4ec",
        },
        {
          url: "/_next/static/chunks/86442-a2c7c775160aa8b8.js",
          revision: "a2c7c775160aa8b8",
        },
        {
          url: "/_next/static/chunks/86444-f8d9095b15ba0e4c.js",
          revision: "f8d9095b15ba0e4c",
        },
        {
          url: "/_next/static/chunks/87059-39d85b9b121524e2.js",
          revision: "39d85b9b121524e2",
        },
        {
          url: "/_next/static/chunks/87261-6e15fb877974a884.js",
          revision: "6e15fb877974a884",
        },
        {
          url: "/_next/static/chunks/87294-f5ab74c8df4736ab.js",
          revision: "f5ab74c8df4736ab",
        },
        {
          url: "/_next/static/chunks/87329-a156a079fa8d3f7b.js",
          revision: "a156a079fa8d3f7b",
        },
        {
          url: "/_next/static/chunks/87692-7e2d2ccc869cb5c7.js",
          revision: "7e2d2ccc869cb5c7",
        },
        {
          url: "/_next/static/chunks/87749-b1db07ecb63e61eb.js",
          revision: "b1db07ecb63e61eb",
        },
        {
          url: "/_next/static/chunks/88049-72768d72bfcef71a.js",
          revision: "72768d72bfcef71a",
        },
        {
          url: "/_next/static/chunks/88219-a2720f6f4c3cbd6d.js",
          revision: "a2720f6f4c3cbd6d",
        },
        {
          url: "/_next/static/chunks/88644-31bd563f7ac6ccd9.js",
          revision: "31bd563f7ac6ccd9",
        },
        {
          url: "/_next/static/chunks/89199-18ac06ceb3499225.js",
          revision: "18ac06ceb3499225",
        },
        {
          url: "/_next/static/chunks/89349-e84c797e0b28a39e.js",
          revision: "e84c797e0b28a39e",
        },
        {
          url: "/_next/static/chunks/89519-5294b6ac71f50762.js",
          revision: "5294b6ac71f50762",
        },
        {
          url: "/_next/static/chunks/89582-36d6facdcc5cae80.js",
          revision: "36d6facdcc5cae80",
        },
        {
          url: "/_next/static/chunks/89664.59c973ce066bb440.js",
          revision: "59c973ce066bb440",
        },
        {
          url: "/_next/static/chunks/89674.9084084ef70e1c89.js",
          revision: "9084084ef70e1c89",
        },
        {
          url: "/_next/static/chunks/8cc6faea.515604bc874b2890.js",
          revision: "515604bc874b2890",
        },
        {
          url: "/_next/static/chunks/90010.5b61194f72830241.js",
          revision: "5b61194f72830241",
        },
        {
          url: "/_next/static/chunks/90162-ed08f57f637ef7dc.js",
          revision: "ed08f57f637ef7dc",
        },
        {
          url: "/_next/static/chunks/90174-108225d8e86e7ff4.js",
          revision: "108225d8e86e7ff4",
        },
        {
          url: "/_next/static/chunks/90749-ab2ff51940c221c2.js",
          revision: "ab2ff51940c221c2",
        },
        {
          url: "/_next/static/chunks/90801-1c735d4aa4f255e3.js",
          revision: "1c735d4aa4f255e3",
        },
        {
          url: "/_next/static/chunks/91553-bbb8feedd6774214.js",
          revision: "bbb8feedd6774214",
        },
        {
          url: "/_next/static/chunks/91581-7dcd4c01f6dcbd2f.js",
          revision: "7dcd4c01f6dcbd2f",
        },
        {
          url: "/_next/static/chunks/91955-f5ba3824ebe3055f.js",
          revision: "f5ba3824ebe3055f",
        },
        {
          url: "/_next/static/chunks/91962-bccefbefb6dd1e0c.js",
          revision: "bccefbefb6dd1e0c",
        },
        {
          url: "/_next/static/chunks/91992.b7d740bdae15e647.js",
          revision: "b7d740bdae15e647",
        },
        {
          url: "/_next/static/chunks/92559.e98b89342d509f40.js",
          revision: "e98b89342d509f40",
        },
        {
          url: "/_next/static/chunks/93756-21f606d795c932b8.js",
          revision: "21f606d795c932b8",
        },
        {
          url: "/_next/static/chunks/94735-32f32322caebe492.js",
          revision: "32f32322caebe492",
        },
        {
          url: "/_next/static/chunks/95720-78857140ed76ca30.js",
          revision: "78857140ed76ca30",
        },
        {
          url: "/_next/static/chunks/95860-7cc047f897098a47.js",
          revision: "7cc047f897098a47",
        },
        {
          url: "/_next/static/chunks/96311.d291128ebf69bf5f.js",
          revision: "d291128ebf69bf5f",
        },
        {
          url: "/_next/static/chunks/96768-71e636becac84d57.js",
          revision: "71e636becac84d57",
        },
        {
          url: "/_next/static/chunks/96907-8792ab76e51baf7a.js",
          revision: "8792ab76e51baf7a",
        },
        {
          url: "/_next/static/chunks/96929.4c200d186e31fd59.js",
          revision: "4c200d186e31fd59",
        },
        {
          url: "/_next/static/chunks/97506-cd9cbc2d7f310eb8.js",
          revision: "cd9cbc2d7f310eb8",
        },
        {
          url: "/_next/static/chunks/97569-fa12c44c3322e7e7.js",
          revision: "fa12c44c3322e7e7",
        },
        {
          url: "/_next/static/chunks/97630.a874face5972d8c2.js",
          revision: "a874face5972d8c2",
        },
        {
          url: "/_next/static/chunks/97919-eef8763dfcdffc0d.js",
          revision: "eef8763dfcdffc0d",
        },
        {
          url: "/_next/static/chunks/98500-202fb27570ee6051.js",
          revision: "202fb27570ee6051",
        },
        {
          url: "/_next/static/chunks/98585-4aa3cc78f1b89973.js",
          revision: "4aa3cc78f1b89973",
        },
        {
          url: "/_next/static/chunks/98751-cfdef9a53eccff53.js",
          revision: "cfdef9a53eccff53",
        },
        {
          url: "/_next/static/chunks/99132-80e1601c25c51141.js",
          revision: "80e1601c25c51141",
        },
        {
          url: "/_next/static/chunks/99383.ef82c1b412d46b50.js",
          revision: "ef82c1b412d46b50",
        },
        {
          url: "/_next/static/chunks/99461-527f590ca68672aa.js",
          revision: "527f590ca68672aa",
        },
        {
          url: "/_next/static/chunks/99497-14535b6f25a07d51.js",
          revision: "14535b6f25a07d51",
        },
        {
          url: "/_next/static/chunks/99652-d971e5634e27524d.js",
          revision: "d971e5634e27524d",
        },
        {
          url: "/_next/static/chunks/99854-58c38d013d43e95b.js",
          revision: "58c38d013d43e95b",
        },
        {
          url: "/_next/static/chunks/ad2866b8.f808aacf3f91f43a.js",
          revision: "f808aacf3f91f43a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/commercial/page-0ad391fe13ce5d5b.js",
          revision: "0ad391fe13ce5d5b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/error-29319a23acda88d5.js",
          revision: "29319a23acda88d5",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/non-commercial/page-62f5a04cb10eb51b.js",
          revision: "62f5a04cb10eb51b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/page-7028d03e886ba6aa.js",
          revision: "7028d03e886ba6aa",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/%5Bid%5D/(tabs)/athletes/page-cafd7ab21efa26ca.js",
          revision: "cafd7ab21efa26ca",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/%5Bid%5D/(tabs)/expenses/page-aba4994fa77920b9.js",
          revision: "aba4994fa77920b9",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/%5Bid%5D/(tabs)/manage/page-3eb3322501deca35.js",
          revision: "3eb3322501deca35",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/%5Bid%5D/(tabs)/order/page-fc7a31618557858a.js",
          revision: "fc7a31618557858a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/%5Bid%5D/(tabs)/page-9e2ae6367df7727a.js",
          revision: "9e2ae6367df7727a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/%5Bid%5D/(tabs)/protocol/page-9c596d9821631cdb.js",
          revision: "9c596d9821631cdb",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/%5Bid%5D/(tabs)/report/page-7e7cf8fbd6d1fce6.js",
          revision: "7e7cf8fbd6d1fce6",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/%5Bid%5D/error-18b326f8c1162588.js",
          revision: "18b326f8c1162588",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/%5Bid%5D/layout-d68a22f1b3cafc40.js",
          revision: "d68a22f1b3cafc40",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/%5Bid%5D/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/accounting/trips/new/page-9fb9bf4d8bad1b15.js",
          revision: "9fb9bf4d8bad1b15",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/club-services/%5Bid%5D/edit/page-7d4fc1694046d50a.js",
          revision: "7d4fc1694046d50a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/club-services/new/page-91a852cb8d04152d.js",
          revision: "91a852cb8d04152d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/club-services/page-6254dd959b10a23b.js",
          revision: "6254dd959b10a23b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/error-bb3895cf1444b45c.js",
          revision: "bb3895cf1444b45c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/general/page-6254dd959b10a23b.js",
          revision: "6254dd959b10a23b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/inventory/page-342b9053d2b74442.js",
          revision: "342b9053d2b74442",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/layout-98de626e797c6cc4.js",
          revision: "98de626e797c6cc4",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/page-fa7af9c4222a2822.js",
          revision: "fa7af9c4222a2822",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/recovery/%5Bid%5D/edit/page-11ed0357d61af8c1.js",
          revision: "11ed0357d61af8c1",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/recovery/new/page-6ef411766ea8bd9c.js",
          revision: "6ef411766ea8bd9c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/recovery/page-d57a032f262b2e3d.js",
          revision: "d57a032f262b2e3d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/services/page-9ed91a002395ef41.js",
          revision: "9ed91a002395ef41",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/shop/%5Bid%5D/edit/page-d2f8c1764780dec7.js",
          revision: "d2f8c1764780dec7",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/shop/new/page-34930fc5db2b5790.js",
          revision: "34930fc5db2b5790",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/shop/page-342b9053d2b74442.js",
          revision: "342b9053d2b74442",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/trainings/%5Bid%5D/edit/page-d518c3bddc6522f5.js",
          revision: "d518c3bddc6522f5",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/trainings/new/page-8233f1baaba1a590.js",
          revision: "8233f1baaba1a590",
        },
        {
          url: "/_next/static/chunks/app/(protected)/catalogs/trainings/page-333f407c8ca136ee.js",
          revision: "333f407c8ca136ee",
        },
        {
          url: "/_next/static/chunks/app/(protected)/certificates/error-66f4d7998c096e99.js",
          revision: "66f4d7998c096e99",
        },
        {
          url: "/_next/static/chunks/app/(protected)/certificates/issue/page-e7e30f0be1bc769c.js",
          revision: "e7e30f0be1bc769c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/certificates/issued/page-026f6b7b8f7de76a.js",
          revision: "026f6b7b8f7de76a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/certificates/layout-72515c4da9a3c357.js",
          revision: "72515c4da9a3c357",
        },
        {
          url: "/_next/static/chunks/app/(protected)/certificates/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/certificates/page-0098ebe6954facae.js",
          revision: "0098ebe6954facae",
        },
        {
          url: "/_next/static/chunks/app/(protected)/certificates/studio/page-bd325dcf50130c4a.js",
          revision: "bd325dcf50130c4a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/certificates/templates/page-a5bf25f2087581fd.js",
          revision: "a5bf25f2087581fd",
        },
        {
          url: "/_next/static/chunks/app/(protected)/dashboard/activity/page-c3a659291429481e.js",
          revision: "c3a659291429481e",
        },
        {
          url: "/_next/static/chunks/app/(protected)/dashboard/error-30e97663915972cd.js",
          revision: "30e97663915972cd",
        },
        {
          url: "/_next/static/chunks/app/(protected)/dashboard/layout-ce595770f75f5d8c.js",
          revision: "ce595770f75f5d8c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/dashboard/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/dashboard/logs/page-20fe3fa1b8281464.js",
          revision: "20fe3fa1b8281464",
        },
        {
          url: "/_next/static/chunks/app/(protected)/dashboard/overview/page-367c97e95b431a04.js",
          revision: "367c97e95b431a04",
        },
        {
          url: "/_next/static/chunks/app/(protected)/dashboard/page-18eb55a7ba26ab68.js",
          revision: "18eb55a7ba26ab68",
        },
        {
          url: "/_next/static/chunks/app/(protected)/declarations/error-d41c120699aa6a2e.js",
          revision: "d41c120699aa6a2e",
        },
        {
          url: "/_next/static/chunks/app/(protected)/declarations/layout-0e3359b28eb0e80a.js",
          revision: "0e3359b28eb0e80a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/declarations/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/declarations/page-a3ceeb93c44865ca.js",
          revision: "a3ceeb93c44865ca",
        },
        {
          url: "/_next/static/chunks/app/(protected)/declarations/templates/page-8be9763542f44a8f.js",
          revision: "8be9763542f44a8f",
        },
        {
          url: "/_next/static/chunks/app/(protected)/documents/error-6a0145b37318d060.js",
          revision: "6a0145b37318d060",
        },
        {
          url: "/_next/static/chunks/app/(protected)/documents/layout-c1d6243b9948b67d.js",
          revision: "c1d6243b9948b67d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/documents/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/documents/page-ad8d090ab8169fbf.js",
          revision: "ad8d090ab8169fbf",
        },
        {
          url: "/_next/static/chunks/app/(protected)/documents/signed/page-233e76ec5fa71f41.js",
          revision: "233e76ec5fa71f41",
        },
        {
          url: "/_next/static/chunks/app/(protected)/documents/templates/page-bd19b29fd52d4f18.js",
          revision: "bd19b29fd52d4f18",
        },
        {
          url: "/_next/static/chunks/app/(protected)/families/%5Bid%5D/error-26ec988fc5b56355.js",
          revision: "26ec988fc5b56355",
        },
        {
          url: "/_next/static/chunks/app/(protected)/families/%5Bid%5D/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/families/%5Bid%5D/page-7047d46481e05a67.js",
          revision: "7047d46481e05a67",
        },
        {
          url: "/_next/static/chunks/app/(protected)/families/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/feedback/campaigns/page-4309d4faef401356.js",
          revision: "4309d4faef401356",
        },
        {
          url: "/_next/static/chunks/app/(protected)/feedback/error-d89890e080031181.js",
          revision: "d89890e080031181",
        },
        {
          url: "/_next/static/chunks/app/(protected)/feedback/layout-2efea9d3b5ed9fd0.js",
          revision: "2efea9d3b5ed9fd0",
        },
        {
          url: "/_next/static/chunks/app/(protected)/feedback/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/feedback/page-b82a9e782183bb02.js",
          revision: "b82a9e782183bb02",
        },
        {
          url: "/_next/static/chunks/app/(protected)/feedback/submissions/page-c2c7df9f8b8143cd.js",
          revision: "c2c7df9f8b8143cd",
        },
        {
          url: "/_next/static/chunks/app/(protected)/feedback/templates/page-6136e137ea857d49.js",
          revision: "6136e137ea857d49",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/general-services/page-777a2f1ae441e3e5.js",
          revision: "777a2f1ae441e3e5",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/general-services/sales/%5Bid%5D/edit/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/general-services/sales/%5Bid%5D/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/general-services/sales/%5Bid%5D/receipt/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/prices/page-4530143dbbc4724c.js",
          revision: "4530143dbbc4724c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/recovery/%5Bid%5D/page-11ed0357d61af8c1.js",
          revision: "11ed0357d61af8c1",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/recovery/new/page-6ef411766ea8bd9c.js",
          revision: "6ef411766ea8bd9c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/recovery/page-aaf93a10137ccca9.js",
          revision: "aaf93a10137ccca9",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/services/%5BserviceId%5D/edit/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/services/%5BserviceId%5D/history/page-daf6948af0ed6a8e.js",
          revision: "daf6948af0ed6a8e",
        },
        {
          url: "/_next/static/chunks/app/(protected)/finances/services/%5BserviceId%5D/print/page-4e4ee7d2f8dca453.js",
          revision: "4e4ee7d2f8dca453",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inquiries/archived/page-33d1ca8b762ee684.js",
          revision: "33d1ca8b762ee684",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inquiries/contacted/page-f4567abf7704b0e3.js",
          revision: "f4567abf7704b0e3",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inquiries/enrolled/page-c183c51bb189517b.js",
          revision: "c183c51bb189517b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inquiries/error-d031c57bb54a837d.js",
          revision: "d031c57bb54a837d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inquiries/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inquiries/new/page-42cccc7c5a3629d8.js",
          revision: "42cccc7c5a3629d8",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inquiries/page-6ba800e7b6c62292.js",
          revision: "6ba800e7b6c62292",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/error-88f16f2cd1d50a1a.js",
          revision: "88f16f2cd1d50a1a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/layout-a2285e66c0ddeddf.js",
          revision: "a2285e66c0ddeddf",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/page-99d17a7dec43c89a.js",
          revision: "99d17a7dec43c89a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/per-child/page-0aaaf361c6989abc.js",
          revision: "0aaaf361c6989abc",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/per-station/page-f045239fc1dd107c.js",
          revision: "f045239fc1dd107c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/ratio/page-0e799c4e3e176b86.js",
          revision: "0e799c4e3e176b86",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/sales/%5Bid%5D/edit/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/sales/%5Bid%5D/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/sales/%5Bid%5D/receipt/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/inventory/sales/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/layout-b35a336102c6a830.js",
          revision: "b35a336102c6a830",
        },
        {
          url: "/_next/static/chunks/app/(protected)/marketing/automations/page-c67997d510f2ab97.js",
          revision: "c67997d510f2ab97",
        },
        {
          url: "/_next/static/chunks/app/(protected)/marketing/composer/page-f41283256c3af6b3.js",
          revision: "f41283256c3af6b3",
        },
        {
          url: "/_next/static/chunks/app/(protected)/marketing/contacts/page-658e95fb6a9e68d4.js",
          revision: "658e95fb6a9e68d4",
        },
        {
          url: "/_next/static/chunks/app/(protected)/marketing/error-f0443c002bef3b66.js",
          revision: "f0443c002bef3b66",
        },
        {
          url: "/_next/static/chunks/app/(protected)/marketing/history/page-5f51e45fdd25963b.js",
          revision: "5f51e45fdd25963b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/marketing/layout-40d3ad5fdcd90266.js",
          revision: "40d3ad5fdcd90266",
        },
        {
          url: "/_next/static/chunks/app/(protected)/marketing/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/marketing/page-0739256e422feb24.js",
          revision: "0739256e422feb24",
        },
        {
          url: "/_next/static/chunks/app/(protected)/marketing/templates/page-9f062c106d1b8559.js",
          revision: "9f062c106d1b8559",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/ai-workouts/new/page-186e5b71628429f8.js",
          revision: "186e5b71628429f8",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/ai-workouts/page-cc1bc5b46a8c2928.js",
          revision: "cc1bc5b46a8c2928",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/assessments/page-6cea0a9273d9fc56.js",
          revision: "6cea0a9273d9fc56",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/attendance/page-4b331fbab171670b.js",
          revision: "4b331fbab171670b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/documents/page-6afe33eeb837b951.js",
          revision: "6afe33eeb837b951",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/layout-f0df380c12943441.js",
          revision: "f0df380c12943441",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/page-6d1ac6ac7db06508.js",
          revision: "6d1ac6ac7db06508",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/parents/page-f295dcfb790229fe.js",
          revision: "f295dcfb790229fe",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/personal/page-65d8fb89111f31e4.js",
          revision: "65d8fb89111f31e4",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/sales/page-d69077e550e0600b.js",
          revision: "d69077e550e0600b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/theory/page-80b9ffb704ab6108.js",
          revision: "80b9ffb704ab6108",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/trainings/page-4c94bc8bdeeb0a9d.js",
          revision: "4c94bc8bdeeb0a9d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/trips/page-3aacc0994fdf295c.js",
          revision: "3aacc0994fdf295c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/(tabs)/volume/page-c1bce135ceb020c9.js",
          revision: "c1bce135ceb020c9",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/amateur-contract/page-7c57f7ad05643c3f.js",
          revision: "7c57f7ad05643c3f",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/athlete-card/page-f26da67068825542.js",
          revision: "f26da67068825542",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/declaration/page-eb1a1f87d75ca71c.js",
          revision: "eb1a1f87d75ca71c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/edit/page-4c38220e262d9ce1.js",
          revision: "4c38220e262d9ce1",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/error-aef9c2e6cf2dd345.js",
          revision: "aef9c2e6cf2dd345",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/internal-rules/page-2bba6b5e5ae0ca78.js",
          revision: "2bba6b5e5ae0ca78",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/layout-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/license-application/page-a92455af6b74f5f2.js",
          revision: "a92455af6b74f5f2",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/medical-certificate/page-e44460221f58d1fa.js",
          revision: "e44460221f58d1fa",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/membership-application/page-cf14dc6d4dec2b6d.js",
          revision: "cf14dc6d4dec2b6d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/participation-travel/page-fd20bd995c13a1a2.js",
          revision: "fd20bd995c13a1a2",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/safety-instruction/page-0a50ed665c6a0079.js",
          revision: "0a50ed665c6a0079",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/school-absence/page-26a85b1d8a865bd3.js",
          revision: "26a85b1d8a865bd3",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/school-release/page-3e978678901a051b.js",
          revision: "3e978678901a051b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/%5Bid%5D/termination-request/page-49739404f062be91.js",
          revision: "49739404f062be91",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/(list)/club/page-7a26ffe2225f0e65.js",
          revision: "7a26ffe2225f0e65",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/(list)/error-91bdce4f54709d63.js",
          revision: "91bdce4f54709d63",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/(list)/families/page-aa446f4c64dd54db.js",
          revision: "aa446f4c64dd54db",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/(list)/guests/page-07f9baf0c972ab2b.js",
          revision: "07f9baf0c972ab2b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/(list)/layout-4a58ba9ab4bdcd43.js",
          revision: "4a58ba9ab4bdcd43",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/(list)/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/(list)/page-cc9bcaa0ecfb7c32.js",
          revision: "cc9bcaa0ecfb7c32",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/(list)/recovery/page-a8b04b6dc80c5b46.js",
          revision: "a8b04b6dc80c5b46",
        },
        {
          url: "/_next/static/chunks/app/(protected)/members/new/page-1c46d935ed05545f.js",
          revision: "1c46d935ed05545f",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/absences/page-3dd669520f006adc.js",
          revision: "3dd669520f006adc",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/accounts/page-16c9355b59442fcc.js",
          revision: "16c9355b59442fcc",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/activity/page-caa1f32b5ae061e1.js",
          revision: "caa1f32b5ae061e1",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/communication/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/corrections/page-aa12fc0e9934e905.js",
          revision: "aa12fc0e9934e905",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/error-fb599134c72e327b.js",
          revision: "fb599134c72e327b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/layout-27c00a9259512695.js",
          revision: "27c00a9259512695",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/messages/page-800e8f11bf463189.js",
          revision: "800e8f11bf463189",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/page-3227677f646899e8.js",
          revision: "3227677f646899e8",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/parents/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/pending/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/parents/requests/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/partners/error-20b5345b0d45f4df.js",
          revision: "20b5345b0d45f4df",
        },
        {
          url: "/_next/static/chunks/app/(protected)/partners/institutional/page-86cda164d0228bd5.js",
          revision: "86cda164d0228bd5",
        },
        {
          url: "/_next/static/chunks/app/(protected)/partners/layout-9e0524bdb1c1cc79.js",
          revision: "9e0524bdb1c1cc79",
        },
        {
          url: "/_next/static/chunks/app/(protected)/partners/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/partners/page-2b4798dc6bfd8296.js",
          revision: "2b4798dc6bfd8296",
        },
        {
          url: "/_next/static/chunks/app/(protected)/partners/sponsors/page-44b303387655657f.js",
          revision: "44b303387655657f",
        },
        {
          url: "/_next/static/chunks/app/(protected)/print-declaration/%5Bid%5D/page-735b7d1806ded9e5.js",
          revision: "735b7d1806ded9e5",
        },
        {
          url: "/_next/static/chunks/app/(protected)/rankings/doubles/page-7c32cc07b11c0476.js",
          revision: "7c32cc07b11c0476",
        },
        {
          url: "/_next/static/chunks/app/(protected)/rankings/error-fe4c2fb9610fc303.js",
          revision: "fe4c2fb9610fc303",
        },
        {
          url: "/_next/static/chunks/app/(protected)/rankings/loading-20fe3fa1b8281464.js",
          revision: "20fe3fa1b8281464",
        },
        {
          url: "/_next/static/chunks/app/(protected)/rankings/mixed/page-b280d2009b0dbe84.js",
          revision: "b280d2009b0dbe84",
        },
        {
          url: "/_next/static/chunks/app/(protected)/rankings/page-bce5c7c097f2c206.js",
          revision: "bce5c7c097f2c206",
        },
        {
          url: "/_next/static/chunks/app/(protected)/rankings/singles/page-aa3ac472c57d4b15.js",
          revision: "aa3ac472c57d4b15",
        },
        {
          url: "/_next/static/chunks/app/(protected)/recovery/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/reports/annual/page-ed17a2a56b94102a.js",
          revision: "ed17a2a56b94102a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/reports/attendance/page-08231637e17e9822.js",
          revision: "08231637e17e9822",
        },
        {
          url: "/_next/static/chunks/app/(protected)/reports/error-7edc6ab11adfd9d9.js",
          revision: "7edc6ab11adfd9d9",
        },
        {
          url: "/_next/static/chunks/app/(protected)/reports/financial/page-7507370dcc61046e.js",
          revision: "7507370dcc61046e",
        },
        {
          url: "/_next/static/chunks/app/(protected)/reports/layout-8b204bf08a1605f2.js",
          revision: "8b204bf08a1605f2",
        },
        {
          url: "/_next/static/chunks/app/(protected)/reports/liabilities/page-683810c1c7563214.js",
          revision: "683810c1c7563214",
        },
        {
          url: "/_next/static/chunks/app/(protected)/reports/loading-231232320cceb3d2.js",
          revision: "231232320cceb3d2",
        },
        {
          url: "/_next/static/chunks/app/(protected)/reports/page-8a648d9da9da6d31.js",
          revision: "8a648d9da9da6d31",
        },
        {
          url: "/_next/static/chunks/app/(protected)/reports/restock/page-2125c2ff46cf767e.js",
          revision: "2125c2ff46cf767e",
        },
        {
          url: "/_next/static/chunks/app/(protected)/reservations/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/sales/%5Bid%5D/edit/page-3003ff958b3d85cb.js",
          revision: "3003ff958b3d85cb",
        },
        {
          url: "/_next/static/chunks/app/(protected)/sales/%5Bid%5D/page-496bbe0d3b91b931.js",
          revision: "496bbe0d3b91b931",
        },
        {
          url: "/_next/static/chunks/app/(protected)/sales/%5Bid%5D/receipt/page-1225d9164dd69514.js",
          revision: "1225d9164dd69514",
        },
        {
          url: "/_next/static/chunks/app/(protected)/sales/error-b7400212dad46255.js",
          revision: "b7400212dad46255",
        },
        {
          url: "/_next/static/chunks/app/(protected)/sales/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/sales/new/page-98290a3cf4044fa6.js",
          revision: "98290a3cf4044fa6",
        },
        {
          url: "/_next/static/chunks/app/(protected)/sales/page-00b4788a74b80098.js",
          revision: "00b4788a74b80098",
        },
        {
          url: "/_next/static/chunks/app/(protected)/sales/paid/page-498d34f5343de418.js",
          revision: "498d34f5343de418",
        },
        {
          url: "/_next/static/chunks/app/(protected)/sales/pending/page-86359d18aa79716e.js",
          revision: "86359d18aa79716e",
        },
        {
          url: "/_next/static/chunks/app/(protected)/schedule/courts/page-d59773ee1868f29d.js",
          revision: "d59773ee1868f29d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/schedule/error-3ae7719a9b4150a0.js",
          revision: "3ae7719a9b4150a0",
        },
        {
          url: "/_next/static/chunks/app/(protected)/schedule/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/schedule/page-5d952a79c3f2870b.js",
          revision: "5d952a79c3f2870b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/schedule/recovery/page-d59773ee1868f29d.js",
          revision: "d59773ee1868f29d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/audit/page-249f9a5f456ea8ab.js",
          revision: "249f9a5f456ea8ab",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/backup/page-a4bdd656575a552e.js",
          revision: "a4bdd656575a552e",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/branding/page-3607bcfac67cd330.js",
          revision: "3607bcfac67cd330",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/error-1fcd3cd39340f672.js",
          revision: "1fcd3cd39340f672",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/general/page-6f3ca778cb390eed.js",
          revision: "6f3ca778cb390eed",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/layout-71c8a64634f2c428.js",
          revision: "71c8a64634f2c428",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/page-277387f372c0b32d.js",
          revision: "277387f372c0b32d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/profile/page-d72721592fb57a75.js",
          revision: "d72721592fb57a75",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/recovery/page-9036974f3772e96e.js",
          revision: "9036974f3772e96e",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/security/page-e267c91e4ee00f7c.js",
          revision: "e267c91e4ee00f7c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/settings/team/page-b361ad3ad30e6feb.js",
          revision: "b361ad3ad30e6feb",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/%5Bid%5D/(tabs)/bracket/page-d00088512bf353f3.js",
          revision: "d00088512bf353f3",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/%5Bid%5D/(tabs)/layout-3a7eab659052f8fe.js",
          revision: "3a7eab659052f8fe",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/%5Bid%5D/(tabs)/matches/page-9bcb73f5c495a7c4.js",
          revision: "9bcb73f5c495a7c4",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/%5Bid%5D/(tabs)/page-b8ece8f1ebd9a7ad.js",
          revision: "b8ece8f1ebd9a7ad",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/%5Bid%5D/(tabs)/participants/page-84b1d6f4b7bf0607.js",
          revision: "84b1d6f4b7bf0607",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/%5Bid%5D/(tabs)/results/page-a9218725d663f7ad.js",
          revision: "a9218725d663f7ad",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/%5Bid%5D/error-8153848abaf6db6f.js",
          revision: "8153848abaf6db6f",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/%5Bid%5D/layout-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/%5Bid%5D/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/active/page-376085c2247813d0.js",
          revision: "376085c2247813d0",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/completed/page-b0745de1e4b7b68e.js",
          revision: "b0745de1e4b7b68e",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/error-d78c39bd815d6c6b.js",
          revision: "d78c39bd815d6c6b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/tournaments/page-b4f70bd1be300c79.js",
          revision: "b4f70bd1be300c79",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/annual-plans/error-7fb448031225773c.js",
          revision: "7fb448031225773c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/annual-plans/layout-06b32ec126c73f1b.js",
          revision: "06b32ec126c73f1b",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/annual-plans/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/annual-plans/page-592589a8740509d0.js",
          revision: "592589a8740509d0",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/annual-plans/templates/page-058469ed4eca8b54.js",
          revision: "058469ed4eca8b54",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/assessments/error-e15af6871189e69c.js",
          revision: "e15af6871189e69c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/assessments/history/page-ac7a626d4e9d8e44.js",
          revision: "ac7a626d4e9d8e44",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/assessments/layout-c6a01b266c3e3e33.js",
          revision: "c6a01b266c3e3e33",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/assessments/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/assessments/page-c6149539ecbca148.js",
          revision: "c6149539ecbca148",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/beep-test/error-a6659f8dea6ee8c0.js",
          revision: "a6659f8dea6ee8c0",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/beep-test/history/page-695a4a6352465b69.js",
          revision: "695a4a6352465b69",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/beep-test/layout-e75780e08057bb78.js",
          revision: "e75780e08057bb78",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/beep-test/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/beep-test/norms/page-9cbc6da29771983c.js",
          revision: "9cbc6da29771983c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/beep-test/page-f9956ca466f865f4.js",
          revision: "f9956ca466f865f4",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/%5Bid%5D/attendees/page-aeb0f4986e12edf6.js",
          revision: "aeb0f4986e12edf6",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/%5Bid%5D/error-de9cca7355ccf65a.js",
          revision: "de9cca7355ccf65a",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/%5Bid%5D/itinerary/page-7c931695a472b60f.js",
          revision: "7c931695a472b60f",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/%5Bid%5D/layout-7e4add365b21aced.js",
          revision: "7e4add365b21aced",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/%5Bid%5D/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/%5Bid%5D/page-7b4611a3b95488eb.js",
          revision: "7b4611a3b95488eb",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/error-28942aa95aa0e7f2.js",
          revision: "28942aa95aa0e7f2",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/page-b883ea28845a3278.js",
          revision: "b883ea28845a3278",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/past/page-0604af14e16813cf.js",
          revision: "0604af14e16813cf",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/camps/upcoming/page-cb83cf24666edc2c.js",
          revision: "cb83cf24666edc2c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/exercises/camp/page-6e3587f2817e1a12.js",
          revision: "6e3587f2817e1a12",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/exercises/court/page-1cd603b07040f901.js",
          revision: "1cd603b07040f901",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/exercises/error-f5079c3a4210f702.js",
          revision: "f5079c3a4210f702",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/exercises/layout-575eac0c1b90bf84.js",
          revision: "575eac0c1b90bf84",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/exercises/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/exercises/page-d8ee0485d7874b51.js",
          revision: "d8ee0485d7874b51",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/exercises/physical/page-f3593065a754b80c.js",
          revision: "f3593065a754b80c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/exercises/textbook/page-2fb8ae253deacdd1.js",
          revision: "2fb8ae253deacdd1",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/planner/%5BsessionId%5D/active/page-49e9e1398c1bdb8c.js",
          revision: "49e9e1398c1bdb8c",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/planner/archive/page-c63a9c1343b1987d.js",
          revision: "c63a9c1343b1987d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/planner/error-071d37798dfb0179.js",
          revision: "071d37798dfb0179",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/planner/layout-69b31a207a2932bc.js",
          revision: "69b31a207a2932bc",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/planner/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/planner/page-9faacdadf5f50265.js",
          revision: "9faacdadf5f50265",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/shadow/error-a14ef8547985b56e.js",
          revision: "a14ef8547985b56e",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/shadow/history/page-1fe5defd44cb3a39.js",
          revision: "1fe5defd44cb3a39",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/shadow/layout-20cfe4429373ff8f.js",
          revision: "20cfe4429373ff8f",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/shadow/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/shadow/page-fb6f7113f548e299.js",
          revision: "fb6f7113f548e299",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/theory/builder/page-006095955b0b5ff5.js",
          revision: "006095955b0b5ff5",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/theory/error-22f64d5980218dbf.js",
          revision: "22f64d5980218dbf",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/theory/history/page-2624f7b38412dc95.js",
          revision: "2624f7b38412dc95",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/theory/layout-01d6b9e1d4cf598d.js",
          revision: "01d6b9e1d4cf598d",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/theory/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/theory/page-7e51de07fc54f802.js",
          revision: "7e51de07fc54f802",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/theory/review/page-99fe7bb2dac0fc15.js",
          revision: "99fe7bb2dac0fc15",
        },
        {
          url: "/_next/static/chunks/app/(protected)/training/theory/sent/page-b92bd938779a9731.js",
          revision: "b92bd938779a9731",
        },
        {
          url: "/_next/static/chunks/app/_global-error/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/_not-found/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/admin/backup/download/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/ai/generate-workout/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/auth/logout/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/auth/session/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/cron/backup/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/cron/check-statuses/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/cron/cleanup-uploads/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/cron/reminders/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/cron/sync-backup/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/inquiries/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/marketing/send-email/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/marketing/unsubscribe/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/parents/session-report/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/quiz/ai-eval/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/quiz/ai-feedback/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/send-email/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/upload/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/version/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/api/weather/forecast/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/cert/%5Bid%5D/page-0805db5246f03f73.js",
          revision: "0805db5246f03f73",
        },
        {
          url: "/_next/static/chunks/app/club/camps/%5Bid%5D/page-3826167a87005747.js",
          revision: "3826167a87005747",
        },
        {
          url: "/_next/static/chunks/app/club/catalog/page-c6c969242ac90e88.js",
          revision: "c6c969242ac90e88",
        },
        {
          url: "/_next/static/chunks/app/club/error-4f108aaf04a79f8c.js",
          revision: "4f108aaf04a79f8c",
        },
        {
          url: "/_next/static/chunks/app/club/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/club/page-26decdd320707225.js",
          revision: "26decdd320707225",
        },
        {
          url: "/_next/static/chunks/app/club/parents/absences/page-de50612c890f139d.js",
          revision: "de50612c890f139d",
        },
        {
          url: "/_next/static/chunks/app/club/parents/attendance/page-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/club/parents/development/page-485ce4812cb893b7.js",
          revision: "485ce4812cb893b7",
        },
        {
          url: "/_next/static/chunks/app/club/parents/documents/page-e99bccb45465f8e8.js",
          revision: "e99bccb45465f8e8",
        },
        {
          url: "/_next/static/chunks/app/club/parents/error-08e026720dfb40c9.js",
          revision: "08e026720dfb40c9",
        },
        {
          url: "/_next/static/chunks/app/club/parents/finances/page-d021c14fd29d88de.js",
          revision: "d021c14fd29d88de",
        },
        {
          url: "/_next/static/chunks/app/club/parents/layout-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/club/parents/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/club/parents/login/page-16928d03215e3c4b.js",
          revision: "16928d03215e3c4b",
        },
        {
          url: "/_next/static/chunks/app/club/parents/page-1b2d55be97ac435a.js",
          revision: "1b2d55be97ac435a",
        },
        {
          url: "/_next/static/chunks/app/club/parents/profile/page-3bdec4c1d1449162.js",
          revision: "3bdec4c1d1449162",
        },
        {
          url: "/_next/static/chunks/app/club/parents/request/page-eee67b5c024c9c33.js",
          revision: "eee67b5c024c9c33",
        },
        {
          url: "/_next/static/chunks/app/club/parents/reset-password/page-367369a29782083e.js",
          revision: "367369a29782083e",
        },
        {
          url: "/_next/static/chunks/app/club/reviews/page-0e2e2bb3118b0029.js",
          revision: "0e2e2bb3118b0029",
        },
        {
          url: "/_next/static/chunks/app/club/schedule/page-0b18010753803ed9.js",
          revision: "0b18010753803ed9",
        },
        {
          url: "/_next/static/chunks/app/club/team/page-bd03128279a3c35d.js",
          revision: "bd03128279a3c35d",
        },
        {
          url: "/_next/static/chunks/app/error-5e477924e79ef585.js",
          revision: "5e477924e79ef585",
        },
        {
          url: "/_next/static/chunks/app/feedback/%5BcampaignId%5D/page-015f7944291b7d6f.js",
          revision: "015f7944291b7d6f",
        },
        {
          url: "/_next/static/chunks/app/global-error-a1f23c0e1c7a7be7.js",
          revision: "a1f23c0e1c7a7be7",
        },
        {
          url: "/_next/static/chunks/app/layout-de2dc5178956de02.js",
          revision: "de2dc5178956de02",
        },
        {
          url: "/_next/static/chunks/app/login/layout-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/login/page-02c91e4bde8fc6c5.js",
          revision: "02c91e4bde8fc6c5",
        },
        {
          url: "/_next/static/chunks/app/not-found-8c519d6a1dde25b2.js",
          revision: "8c519d6a1dde25b2",
        },
        {
          url: "/_next/static/chunks/app/page-b1526be71966e388.js",
          revision: "b1526be71966e388",
        },
        {
          url: "/_next/static/chunks/app/privacy-policy/page-1d0a76a750f57c83.js",
          revision: "1d0a76a750f57c83",
        },
        {
          url: "/_next/static/chunks/app/quiz/%5Btoken%5D/page-0fd650a3d9cb08fd.js",
          revision: "0fd650a3d9cb08fd",
        },
        {
          url: "/_next/static/chunks/app/recovery-zone/catalog/page-8ae08702b9ba60cc.js",
          revision: "8ae08702b9ba60cc",
        },
        {
          url: "/_next/static/chunks/app/recovery-zone/error-4b1361e88bd93f3b.js",
          revision: "4b1361e88bd93f3b",
        },
        {
          url: "/_next/static/chunks/app/recovery-zone/loading-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/recovery-zone/page-2ee674b679dd2141.js",
          revision: "2ee674b679dd2141",
        },
        {
          url: "/_next/static/chunks/app/recovery-zone/reviews/page-166ac357a91608e0.js",
          revision: "166ac357a91608e0",
        },
        {
          url: "/_next/static/chunks/app/recovery-zone/team/page-c42173374cd63100.js",
          revision: "c42173374cd63100",
        },
        {
          url: "/_next/static/chunks/app/sign-trip/%5Btoken%5D/page-ee68b1095c66fa70.js",
          revision: "ee68b1095c66fa70",
        },
        {
          url: "/_next/static/chunks/app/sign/%5Btoken%5D/page-e13029d225012f1e.js",
          revision: "e13029d225012f1e",
        },
        {
          url: "/_next/static/chunks/app/sitemap.xml/route-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/app/terms/page-1d0a76a750f57c83.js",
          revision: "1d0a76a750f57c83",
        },
        {
          url: "/_next/static/chunks/bc98253f.fb937ef836e40a04.js",
          revision: "fb937ef836e40a04",
        },
        {
          url: "/_next/static/chunks/d648eb28.7a18e05fe077f46e.js",
          revision: "7a18e05fe077f46e",
        },
        {
          url: "/_next/static/chunks/d8adc87b-c2a949688d406894.js",
          revision: "c2a949688d406894",
        },
        {
          url: "/_next/static/chunks/eeb5c378-848a8ac131c9fe73.js",
          revision: "848a8ac131c9fe73",
        },
        {
          url: "/_next/static/chunks/framework-96bdfe250dcfff30.js",
          revision: "96bdfe250dcfff30",
        },
        {
          url: "/_next/static/chunks/main-84284a797be67466.js",
          revision: "84284a797be67466",
        },
        {
          url: "/_next/static/chunks/main-app-c0cecef0e26a1547.js",
          revision: "c0cecef0e26a1547",
        },
        {
          url: "/_next/static/chunks/next/dist/client/components/builtin/app-error-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/next/dist/client/components/builtin/forbidden-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/next/dist/client/components/builtin/unauthorized-0b51534f4a2bd586.js",
          revision: "0b51534f4a2bd586",
        },
        {
          url: "/_next/static/chunks/polyfills-42372ed130431b0a.js",
          revision: "846118c33b2c0e922d7b3a7676f81f6f",
        },
        {
          url: "/_next/static/chunks/webpack-5d3fd86396313f93.js",
          revision: "5d3fd86396313f93",
        },
        {
          url: "/_next/static/css/1405a3abaf65d795.css",
          revision: "1405a3abaf65d795",
        },
        {
          url: "/_next/static/css/3450ed56e145dbe9.css",
          revision: "3450ed56e145dbe9",
        },
        {
          url: "/_next/static/media/19cfc7226ec3afaa-s.woff2",
          revision: "9dda5cfc9a46f256d0e131bb535e46f8",
        },
        {
          url: "/_next/static/media/21350d82a1f187e9-s.woff2",
          revision: "4e2553027f1d60eff32898367dd4d541",
        },
        {
          url: "/_next/static/media/8e9860b6e62d6359-s.woff2",
          revision: "01ba6c2a184b8cba08b0d57167664d75",
        },
        {
          url: "/_next/static/media/ba9851c3c22cd980-s.woff2",
          revision: "9e494903d6b0ffec1a1e14d34427d44d",
        },
        {
          url: "/_next/static/media/c5fe6dc8356a8c31-s.woff2",
          revision: "027a89e9ab733a145db70f09b8a18b42",
        },
        {
          url: "/_next/static/media/df0a9ae256c0569c-s.woff2",
          revision: "d54db44de5ccb18886ece2fda72bdfe0",
        },
        {
          url: "/_next/static/media/e4af272ccee01ff0-s.woff2",
          revision: "65850a373e258f1c897a2b3d75eb74de",
        },
        {
          url: "/apple-touch-icon.png",
          revision: "c9e261202a7a97eac99bbe8e9c41b182",
        },
        { url: "/bk-hero.png", revision: "f67976fd400f884241fe62b3aae12ad7" },
        { url: "/bk-hero.webp", revision: "97c1570c137e4cd4b4ff4c9d05193805" },
        {
          url: "/declaration/Декларация за информирано съгласие BG ENG.pdf",
          revision: "6d74aaab3cd94d111f5cf9d6c850efd5",
        },
        {
          url: "/fonts/Roboto-Regular.ttf",
          revision: "8f793587dcf03f31c551c5b60d175fc2",
        },
        {
          url: "/hall/165890237_132346365562510_5421117510163758410_n.jpg",
          revision: "61fc63f9458558685af18bc7e0f769e5",
        },
        {
          url: "/hall/166433767_132346402229173_4551188402559547364_n.jpg",
          revision: "46e958d79b971eb78057d98ccc3a9d04",
        },
        {
          url: "/hall/166462661_132346298895850_7353097809881932011_n.jpg",
          revision: "d16e4e71698e22e0a2d2232ff752a658",
        },
        {
          url: "/hall/193064080_173350634795416_8655585568211548377_n.jpg",
          revision: "f4088d2f9c0d377a022d73533df6286f",
        },
        {
          url: "/hall/487501140_1195924842537985_3658616455044293768_n.jpg",
          revision: "4dbb1ebb5a7403bb47618178d3ee6298",
        },
        {
          url: "/hall/БАДМИНТОН КЛУБ ГЪЛЪБОВО (2).jpg",
          revision: "bf47b23b6c546f043eaf23a7e69d0a8e",
        },
        {
          url: "/hall/БАДМИНТОН КЛУБ ГЪЛЪБОВО (3).jpg",
          revision: "1ea3e0edc4867211d4e5f4eba100d93a",
        },
        {
          url: "/hall/БАДМИНТОН КЛУБ ГЪЛЪБОВО (4).jpg",
          revision: "bb5046adcfc7aacab2cae90da52ddae6",
        },
        {
          url: "/hall/БАДМИНТОН КЛУБ ГЪЛЪБОВО (5).jpg",
          revision: "aad5e46f7f374d20044ca3509e0f6cf4",
        },
        {
          url: "/hall/БАДМИНТОН КЛУБ ГЪЛЪБОВО (6).jpg",
          revision: "5aa645919f3b7c3c256d1fb9bcd9f34f",
        },
        {
          url: "/hall/БАДМИНТОН КЛУБ ГЪЛЪБОВО (7).jpg",
          revision: "6039bb4cf96e31d2fa71d2c247d8ebaf",
        },
        {
          url: "/hall/БАДМИНТОН КЛУБ ГЪЛЪБОВО.jpg",
          revision: "c39f9a096bd2a18048972158a1df86e9",
        },
        {
          url: "/icons/LOGO.jpg",
          revision: "93f7b9a2c023c623d93e4149d8489a1a",
        },
        {
          url: "/icons/LOGO.webp",
          revision: "a21ec55826dc37cbf619dbc8f8a1acb7",
        },
        {
          url: "/icons/badge-option-3-light-squircle.png",
          revision: "6aab65b847d18c26d90f2dd8708e9f17",
        },
        {
          url: "/icons/favicon-48.webp",
          revision: "a68dc9cdd0e0670b2a6905b182b1ecc3",
        },
        {
          url: "/icons/icon-192x192.png",
          revision: "c6e2fbc35eec67d73f1cd7cc383fa46c",
        },
        {
          url: "/icons/icon-512x512.png",
          revision: "263d9474238a6d36347048b6b3e343cd",
        },
        {
          url: "/icons/logo-128.webp",
          revision: "0bd50656a07cea1ec01ef70979a4bb25",
        },
        {
          url: "/icons/recovery-192x192.png",
          revision: "2281dc2d8e04e92be7e30402d14cbff5",
        },
        {
          url: "/icons/recovery-512x512.png",
          revision: "aa322ac3f81aa6fc70d01d147e33f5bc",
        },
        { url: "/legs.webp", revision: "0f58f5dff14551715af590b08918cf0e" },
        { url: "/logo.png", revision: "dcd249cdc1fb9ed48fdf3f8b5b024968" },
        { url: "/manifest.json", revision: "4237f841c3c5c9e6513eb2c3b59df3cb" },
        { url: "/og-image.jpg", revision: "db12f29e7fa812a8ebb9e819adf5665a" },
        { url: "/pelvis.webp", revision: "3fdfad04c6f4787d609a6ee8cc733b16" },
        {
          url: "/recovery-zone/1.png",
          revision: "cf10326c35a685365e429f0f14fca07d",
        },
        {
          url: "/recovery-zone/dryanovo 1.jpeg",
          revision: "2163e6f39d0a1d2f74c1adcadac5ab50",
        },
        {
          url: "/recovery-zone/dryanovo 2.jpg",
          revision: "ed5678b68695dff5b24a5f70237bba01",
        },
        {
          url: "/recovery-zone/dryanovo 3.jpg",
          revision: "fc1529d0203d5a41deb01d8e59a8cafa",
        },
        {
          url: "/recovery-zone/dryanovo 4.jpg",
          revision: "bdc457689013e2b42d844bd2a64b3796",
        },
        {
          url: "/recovery-zone/dryanovo 5.jpg",
          revision: "931d0711c0d601e01246149b10b97ad6",
        },
        {
          url: "/recovery-zone/dryanovo 6.jpg",
          revision: "fcb7487015199bf5bb0e90f24e92fab6",
        },
        {
          url: "/recovery-zone/dryanovo 7.jpg",
          revision: "8cbdb70b4cc318b4bccbfaec629de8c3",
        },
        {
          url: "/recovery-zone/dryanovo zone.jpg",
          revision: "8edebbeb893513ec367db94ea6481ab9",
        },
        {
          url: "/recovery-zone/gabrovo 1.jpg",
          revision: "8bf8e12ebc51926ca7c2865226800cc4",
        },
        {
          url: "/recovery-zone/gabrovo zone.jpg",
          revision: "73b8df7f30362a77193c66f9020c7413",
        },
        {
          url: "/recovery-zone/rz-badge.png",
          revision: "5e8b81e32d981e203400f257e9e20427",
        },
        {
          url: "/recovery-zone/rz-icon-square.png",
          revision: "5e8b81e32d981e203400f257e9e20427",
        },
        {
          url: "/recovery-zone/rz-logo-horizontal.png",
          revision: "94ffd4b03d702d9a0c3b2ed78b11dbc7",
        },
        { url: "/robots.txt", revision: "eae1466b098e2e9aaa8bad224ecc19c1" },
        {
          url: "/shadow/common/krai.mp3",
          revision: "0b964fc4975af77dfbd25c13b054a9c1",
        },
        {
          url: "/shadow/common/krai_pochivka.mp3",
          revision: "201074b7eb0f1bab59405ff5ceec1426",
        },
        {
          url: "/shadow/common/lek_podskok.mp3",
          revision: "476266cb657ccf689a669d74b8f00c98",
        },
        {
          url: "/shadow/common/pochivka.mp3",
          revision: "ea82b336ec7001349f65d955f9cc1e6c",
        },
        {
          url: "/shadow/common/podgotvi_se.mp3",
          revision: "09b7872c937f18be856ba9dac78f2f81",
        },
        {
          url: "/shadow/common/split_step.mp3",
          revision: "476266cb657ccf689a669d74b8f00c98",
        },
        {
          url: "/shadow/common/tsentar.mp3",
          revision: "b67e2d0a00c4428b7dd718ad5828baf0",
        },
        {
          url: "/shadow/shots/dobivane.mp3",
          revision: "918d9c5966c589165dd05592278af7c0",
        },
        {
          url: "/shadow/shots/dulgo_po_diagonal.mp3",
          revision: "de7d38698d5bb942a6ff755dd08cd184",
        },
        {
          url: "/shadow/shots/dulgo_po_prava.mp3",
          revision: "aa3d9d06c17a0a7bdf71d087512143ce",
        },
        {
          url: "/shadow/shots/iztegliane_po_diagonal.mp3",
          revision: "90d6bab48d584a7332b63fbbe4814c65",
        },
        {
          url: "/shadow/shots/iztegliane_po_prava.mp3",
          revision: "12a5e1722bacce2f40b712a39fc77c72",
        },
        {
          url: "/shadow/shots/kuso_diagonal.mp3",
          revision: "bc44f4578ce3f9c88a57290668f7394c",
        },
        {
          url: "/shadow/shots/kuso_prava.mp3",
          revision: "1644e84596f8ad86d4278d49c30aab17",
        },
        {
          url: "/shadow/shots/plosko_po_diagonal.mp3",
          revision: "449f4aa5355f372b3fd2ddfdef234745",
        },
        {
          url: "/shadow/shots/plosko_po_prava.mp3",
          revision: "e5064dea9df28bca5b70b675b257b390",
        },
        {
          url: "/shadow/shots/polusmach_po_diagonal.mp3",
          revision: "b83f6d74cf1999586b452eb63dc80469",
        },
        {
          url: "/shadow/shots/polusmach_po_prava.mp3",
          revision: "bdca0367396af43bb9dbb6964ff85b56",
        },
        {
          url: "/shadow/shots/skasiavane_po_diagonal.mp3",
          revision: "6a7e0991b5d59349d411267e72ce4a74",
        },
        {
          url: "/shadow/shots/skasiavane_prava.mp3",
          revision: "795dea6920c35842f06e46bfa20e2adb",
        },
        {
          url: "/shadow/shots/smach_po_diagonal.mp3",
          revision: "a5b74878a0e2c516a69c57c8c2b72977",
        },
        {
          url: "/shadow/shots/smach_po_prava.mp3",
          revision: "cc20cccb2bd6c1e09352a6f826e554e6",
        },
        {
          url: "/shadow/shots/smach_s_otskok_po_diagonal.mp3",
          revision: "cf4d0929218c928c5bec0aa92be5834f",
        },
        {
          url: "/shadow/shots/smach_s_otskok_po_prava.mp3",
          revision: "0b8e64a7ed6a7915c87a6e82d5d9b850",
        },
        {
          url: "/shadow/shots/zashtita.mp3",
          revision: "8e92c0ac92a9f3e6c073a43bab58b8a4",
        },
        {
          url: "/shadow/zones/bekhend_mrezha.mp3",
          revision: "5d845a4bda44671169ded844928c98d2",
        },
        {
          url: "/shadow/zones/bekhend_sreda.mp3",
          revision: "6aedf5041ceaa9f5928ba8f1618c9a6d",
        },
        {
          url: "/shadow/zones/bekhend_zadna_linia.mp3",
          revision: "c4e453b2f5bc16909de235a75d8f45c7",
        },
        {
          url: "/shadow/zones/forhend_mrezha.mp3",
          revision: "a55436461e1b27f5cb708a952a5d2cf5",
        },
        {
          url: "/shadow/zones/forhend_sreda.mp3",
          revision: "2bd6ebdbded63f6c8b1bafaf8f0db9d8",
        },
        {
          url: "/shadow/zones/forhend_zadna_linia.mp3",
          revision: "c1abf2c5679fc164fc3bb6ef52a31c97",
        },
        {
          url: "/shadow/zones/overhead_zadna_linia.mp3",
          revision: "e2f50b8718c38f0962f1cfd7bf1ba14e",
        },
        {
          url: "/team/ivaila.jpg",
          revision: "122a37a4c358018a980e70559656f03c",
        },
        {
          url: "/team/julien.jpg",
          revision: "1bb224d8739afa591800cd785739b057",
        },
        {
          url: "/team/mira georgieva.jpg",
          revision: "3fbd182d3211fd6e791abd26bb2f70fa",
        },
        {
          url: "/team/mira-logo.png",
          revision: "56ccd2524883644a457ead8fac34e737",
        },
        {
          url: "/team/miroslav.jpg",
          revision: "61a65ff3071f78a7f80368f0bce6ef46",
        },
        {
          url: "/team/teodora.jpg",
          revision: "313a88f5bc2232a78468c97f3147fbc0",
        },
        {
          url: "/team/veronika.jpg",
          revision: "d23845b3030744f7268dd6dad514ddc1",
        },
        {
          url: "/team/veselin.jpg",
          revision: "03f9a471a8fc7a53088045eea7a5c0a6",
        },
        {
          url: "/team/viktoria.jpg",
          revision: "8fb6a58bdc28abe220e3fffb813421c0",
        },
        {
          url: "/team/zhivko.jpg",
          revision: "60acfd418b8210353a7e42b342ffa6f7",
        },
        {
          url: "/vendor/pdfjs/pdf.min.js",
          revision: "6a4f6963a3126ba3f8ee45071b4b93ba",
        },
        {
          url: "/vendor/pdfjs/pdf.worker.min.js",
          revision: "35d5959c2936d47e259d5de02468d7d0",
        },
        { url: "/zones/arm.png", revision: "1c4948e2b23e0190de702e345cde4279" },
        {
          url: "/zones/arm.webp",
          revision: "a6e6f3121c90ebfeecf238934bfb9a98",
        },
        {
          url: "/zones/legs.webp",
          revision: "4f7022717f98bfa306b1755df8322bab",
        },
        {
          url: "/zones/pelvis.webp",
          revision: "2e24a39c1f002727c5b7404385f3b0f3",
        },
        {
          url: "/планове/абонамент - дете  втора снимка.png",
          revision: "5988508a64e03ef0362add13b347a846",
        },
        {
          url: "/планове/абонамент - дете  втора снимка.webp",
          revision: "dff52477ff43836a6e8bea15b4d26044",
        },
        {
          url: "/планове/абонамент - дете .png",
          revision: "2902c77fc4ad68299a1973cfbbabb5cd",
        },
        {
          url: "/планове/абонамент - дете .webp",
          revision: "23b19361f7840b9553f6712a2ecd93b0",
        },
        {
          url: "/планове/абонамент - любител .png",
          revision: "bad0701bd58326a42cfda3f12bb14fa2",
        },
        {
          url: "/планове/абонамент - любител .webp",
          revision: "a509a518d5287f2219a13f79228d6954",
        },
        {
          url: "/планове/персонална тренировка - дете .png",
          revision: "de6c6ac9fd4e68a8062c7dfc9abe08ce",
        },
        {
          url: "/планове/персонална тренировка - дете .webp",
          revision: "61c04ad9c69051c8dc4a30dc18d312b9",
        },
        {
          url: "/планове/персонална тренировка - любител .png",
          revision: "5a8b37d6b8ef57cb5a7cea12694fc3b2",
        },
        {
          url: "/планове/персонална тренировка - любител .webp",
          revision: "954996cc67499f68a976d15c92d1fcd0",
        },
      ],
      { ignoreURLParametersMatching: [/^utm_/, /^fbclid$/] }
    ),
    e.cleanupOutdatedCaches(),
    e.registerRoute(
      "/",
      new e.NetworkFirst({
        cacheName: "start-url",
        plugins: [
          {
            cacheWillUpdate: async ({ response: e }) =>
              e && "opaqueredirect" === e.type
                ? new Response(e.body, {
                    status: 200,
                    statusText: "OK",
                    headers: e.headers,
                  })
                : e,
          },
        ],
      }),
      "GET"
    ),
    e.registerRoute(
      /^\/(?:api|dashboard|login|members|families|finances|sales|schedule|reservations|subscriptions|inventory|tournaments|rankings|reports|settings|accounting|training|camps|declarations|certificates|documents|parents|partners|catalogs|feedback|marketing|inquiries|recovery|sign|sign-trip)(?:\/|$)/i,
      new e.NetworkOnly(),
      "GET"
    ),
    e.registerRoute(
      /^\/_next\/static\/.*/i,
      new e.CacheFirst({
        cacheName: "next-static-assets",
        plugins: [
          new e.ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 2592e3 }),
        ],
      }),
      "GET"
    ),
    e.registerRoute(
      /^\/shadow\/.*\.(?:mp3|wav|ogg)$/i,
      new e.CacheFirst({
        cacheName: "shadow-audio-offline-v1",
        plugins: [
          new e.ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 7776e3 }),
        ],
      }),
      "GET"
    ),
    e.registerRoute(
      /^https:\/\/firebasestorage\.googleapis\.com\/.*/i,
      new e.NetworkFirst({
        cacheName: "firebase-storage-cache",
        plugins: [
          new e.ExpirationPlugin({ maxEntries: 15, maxAgeSeconds: 604800 }),
        ],
      }),
      "GET"
    ),
    e.registerRoute(
      /^https:\/\/firestore\.googleapis\.com\/.*/i,
      new e.NetworkOnly(),
      "GET"
    ),
    e.registerRoute(/\.(?:pdf|mp4|webm)$/i, new e.NetworkOnly(), "GET"));
});
