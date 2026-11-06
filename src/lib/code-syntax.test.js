import {checkSyntax} from "./code-syntax";
import {test,expect} from "bun:test";
test("x",()=>{expect(checkSyntax("a.ts","export const a=(x:number)=>x;")).toBeNull();
expect(checkSyntax("a.ts","export function f(){\n...\n}")).not.toBeNull();
expect(checkSyntax("a.tsx","const a = <div>{1}</div>")).toBeNull();
expect(checkSyntax("a.tsx","const a = (;")).not.toBeNull();});
