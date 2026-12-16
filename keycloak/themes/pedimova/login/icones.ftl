<#-- Icons of the Pedimova login pages: the same Lucide icons the screens use. -->
<#macro svg classe="">
<svg class="icone ${classe}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><#nested></svg>
</#macro>

<#macro marca>
<svg class="marca-simbolo" viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false"><path d="M12 7.5 L19.4 11.75 V20.25 L12 24.5 L4.6 20.25 V11.75 Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="16" r="2.25" fill="currentColor"/><path d="M19.4 11.75 L25.5 8.25 M19.4 16 H26.5 M19.4 20.25 L25.5 23.75" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><circle cx="25.5" cy="8.25" r="1.75" fill="currentColor"/><circle cx="26.5" cy="16" r="1.75" fill="currentColor"/><circle cx="25.5" cy="23.75" r="1.75" fill="currentColor"/></svg>
</#macro>

<#macro escudo classe=""><@svg classe><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></@svg></#macro>
<#macro fone classe=""><@svg classe><path d="M3 11h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5Zm0 0a9 9 0 1 1 18 0m0 0v5a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3Z"/><path d="M21 16v2a4 4 0 0 1-4 4h-5"/></@svg></#macro>
<#macro pacote classe=""><@svg classe><path d="M12 22V12"/><path d="m16 17 2 2 4-4"/><path d="M21 11.127V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.729l7 4a2 2 0 0 0 2 .001l1.32-.753"/><path d="M3.29 7 12 12l8.71-5"/><path d="m7.5 4.27 8.997 5.148"/></@svg></#macro>
<#macro carteira classe=""><@svg classe><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></@svg></#macro>
<#macro entrar classe=""><@svg classe><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/></@svg></#macro>
<#macro voltar classe=""><@svg classe><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></@svg></#macro>
<#macro chave classe=""><@svg classe><path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/></@svg></#macro>
<#macro alerta classe=""><@svg classe><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></@svg></#macro>
