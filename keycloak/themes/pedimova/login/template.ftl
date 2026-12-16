<#import "icones.ftl" as icones>
<#--
  Layout of every Pedimova login page: the background of the site, the brand
  and a card. The login page tells the card which profile the person chose
  (resources/js/perfil.js); the other pages, such as errors, show the card
  without a profile.
-->
<#macro registrationLayout bodyClass="" displayInfo=false displayMessage=true displayRequiredFields=false>
<!DOCTYPE html>
<html lang="${lang}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <meta name="color-scheme" content="dark">
    <title>${msg("pedimovaPageTitle")}</title>
    <link rel="icon" href="${url.resourcesPath}/img/favicon.svg" type="image/svg+xml">
    <#if properties.styles?has_content>
        <#list properties.styles?split(' ') as style>
            <link href="${url.resourcesPath}/${style}" rel="stylesheet">
        </#list>
    </#if>
</head>

<body class="${bodyClass}" data-page-id="login-${pageId}">
<div class="fundo" aria-hidden="true">
    <div class="fundo-grade"></div>
    <div class="fundo-luz fundo-luz-1"></div>
    <div class="fundo-luz fundo-luz-2"></div>
</div>

<main class="pagina">
    <p class="marca">
        <@icones.marca/>
        <span class="marca-nome">Pedi<span>mova</span></span>
    </p>

    <section class="cartao" aria-labelledby="kc-page-title">
        <span class="cartao-linha" aria-hidden="true"></span>

        <#if client?? && client.baseUrl?has_content>
            <a class="voltar" href="${client.baseUrl}">
                <@icones.voltar/>
                ${msg("pedimovaChangeProfile")}
            </a>
        </#if>

        <header class="cabecalho">
            <span class="perfil-icone" aria-hidden="true">
                <@icones.entrar "icone-perfil icone-geral"/>
                <@icones.escudo "icone-perfil icone-administrador"/>
                <@icones.fone "icone-perfil icone-atendente"/>
                <@icones.pacote "icone-perfil icone-estoquista"/>
                <@icones.carteira "icone-perfil icone-financeiro"/>
            </span>
            <div>
                <p class="sobretitulo">${msg("pedimovaOverline")}</p>
                <h1 id="kc-page-title"><#nested "header"></h1>
            </div>
        </header>
        <#-- Runs here, before the rest of the page is drawn, so the title
             never shows a different profile first. -->
        <script src="${url.resourcesPath}/js/perfil.js"></script>

        <#if auth?has_content && auth.showUsername() && !auth.showResetCredentials()>
            <#nested "show-username">
            <div class="conta-escolhida">
                <span class="conta-escolhida-rotulo">${msg("pedimovaSignedInAs")}</span>
                <strong id="kc-attempted-username">${auth.attemptedUsername}</strong>
                <a id="reset-login" href="${url.loginRestartFlowUrl}">${msg("restartLoginTooltip")}</a>
            </div>
        </#if>

        <#-- Messages for the whole page; a wrong user or password is shown by
             the login page itself, next to the fields. -->
        <#if displayMessage && message?has_content && (message.type != 'warning' || !isAppInitiatedAction??)>
            <div class="aviso aviso-${message.type}" role="<#if message.type = 'error'>alert<#else>status</#if>">
                <@icones.alerta/>
                <span class="aviso-texto">${kcSanitize(message.summary)?no_esc}</span>
            </div>
        </#if>

        <div class="conteudo">
            <#nested "form">

            <#if auth?has_content && auth.showTryAnotherWayLink()>
                <form id="kc-select-try-another-way-form" action="${url.loginAction}" method="post">
                    <input type="hidden" name="tryAnotherWay" value="on">
                    <button class="botao-link" type="submit">${msg("doTryAnotherWay")}</button>
                </form>
            </#if>

            <#nested "socialProviders">

            <#if displayInfo>
                <div class="informacao"><#nested "info"></div>
            </#if>
        </div>

        <footer class="rodape">
            <@icones.escudo/>
            <span>${msg("pedimovaFooter")}</span>
        </footer>
    </section>
</main>
</body>
</html>
</#macro>
