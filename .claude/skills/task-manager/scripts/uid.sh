#!/usr/bin/env bash
# Lista uid y correo de las cuentas del emulador de Auth (para seed.sh / cleanup.sh).
. "$(dirname "$0")/env.sh"
curl -sf -H "Authorization: Bearer owner" \
  "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/$DEMO_PROJECT/accounts:batchGet" |
  node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const u=JSON.parse(s).users||[];if(!u.length)console.log("(sin cuentas: entra primero en el front)");for(const x of u)console.log(x.localId, x.email||"", x.displayName||"")})' ||
  echo "El emulador de Auth no responde en :9099" >&2
