import { describe, expect, it } from "vitest";
import { resolveViewerLanguage } from "@/src/features/projects/components/project-view/code-viewer/utils";
import { extractOutline } from "@/src/features/projects/components/project-view/code-viewer/outline";
import { languageLabel } from "@/src/features/projects/components/project-view/code-viewer/viewer-insights";
import { highlightCode } from "@/src/features/projects/components/project-view/code-viewer/highlight";
import { chunkCode, detectLanguage } from "@/src/features/rag/services/code-chunker";

const SAMPLE_SOL = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Ownable.sol";

interface IVault {
    function deposit() external payable;
}

contract Vault is Ownable, IVault {
    struct Deposit {
        address user;
        uint256 amount;
    }

    enum Status { Active, Paused }

    event Deposited(address indexed user, uint256 amount);
    error ZeroAmount();

    modifier nonZero(uint256 amount) {
        if (amount == 0) revert ZeroAmount();
        _;
    }

    constructor() {}

    function deposit() external payable override nonZero(msg.value) {
        emit Deposited(msg.sender, msg.value);
    }
}
`;

describe("Solidity support across backend and viewer", () => {
  it("resolves .sol files to 'solidity' in both viewer and RAG chunker", () => {
    expect(resolveViewerLanguage("contracts/Vault.sol")).toBe("solidity");
    expect(resolveViewerLanguage("/Vault.SOL")).toBe("solidity");
    expect(detectLanguage("contracts/Vault.sol")).toBe("solidity");
    expect(languageLabel("solidity")).toBe("Solidity");
    expect(languageLabel("sol")).toBe("Solidity");
  });

  it("extracts Solidity symbols for the code outline", () => {
    const symbols = extractOutline(SAMPLE_SOL, "solidity");
    const names = symbols.map((s) => s.name);
    expect(names).toContain("IVault");
    expect(names).toContain("Vault");
    expect(names).toContain("Deposit");
    expect(names).toContain("Status");
    expect(names).toContain("Deposited");
    expect(names).toContain("ZeroAmount");
    expect(names).toContain("nonZero");
    expect(names).toContain("constructor");
    expect(names).toContain("deposit");
  });

  it("chunks Solidity files with contract boundaries and import enrichment", () => {
    const chunks = chunkCode(SAMPLE_SOL, "contracts/Vault.sol");
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.some((c) => c.scopeLabel === "IVault")).toBe(true);
    expect(chunks.some((c) => c.scopeLabel === "Vault")).toBe(true);
    expect(chunks.some((c) => c.content.includes('import "./Ownable.sol";'))).toBe(
      true,
    );
  });

  it("highlights Solidity via Shiki JS regex engine", async () => {
    const html = await highlightCode(SAMPLE_SOL, "solidity", "github-dark");
    expect(html).toContain("<pre");
    expect(html).toContain("Vault");
    expect(html).toContain("solidity");
  });

  it("ignores braces and slashes inside block comments and strings when chunking Solidity", () => {
    const trickySol = `/*
Multi-line license header
with blank line above import
*/
pragma solidity ^0.8.20;

import "./Base.sol";

contract Tricky {
    string public constant URL = "https://example.com/}";
    /* closing brace in block comment } should not split contract */
    function check() external pure returns (bool) {
        return true;
    }
}

contract Second {
    function ping() external pure returns (uint256) {
        return 1;
    }
}
`;
    const chunks = chunkCode(trickySol, "contracts/Tricky.sol");
    const trickyChunk = chunks.find((c) => c.scopeLabel === "Tricky");
    const secondChunk = chunks.find((c) => c.scopeLabel === "Second");
    expect(trickyChunk).toBeDefined();
    expect(trickyChunk!.content).toContain("function check()");
    expect(trickyChunk!.content).toContain('import "./Base.sol";');
    expect(secondChunk).toBeDefined();
  });
});
