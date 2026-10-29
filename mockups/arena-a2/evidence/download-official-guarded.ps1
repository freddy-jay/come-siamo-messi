$ErrorActionPreference = 'Stop'
$OFFICIAL_HOST = @('ec.europa.eu', 'www1.finanze.gov.it')
$EvidenceDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$Handler = [System.Net.Http.HttpClientHandler]::new()
$Handler.AllowAutoRedirect = $false
$Client = [System.Net.Http.HttpClient]::new($Handler)
function Get-Official([string]$Url) {
  $Uri = [Uri]$Url
  if ($Uri.Scheme -ne 'https' -or $OFFICIAL_HOST -notcontains $Uri.Host) { throw "OFFICIAL_HOST blocked URL: $Url" }
  for ($Attempt = 0; $Attempt -lt 6; $Attempt++) {
    $Request = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get, $Uri)
    $Response = $Client.SendAsync($Request).GetAwaiter().GetResult()
    if ([int]$Response.StatusCode -ge 300 -and [int]$Response.StatusCode -lt 400) {
      $Next = [Uri]::new($Uri, $Response.Headers.Location)
      if ($Next.Scheme -ne 'https' -or $OFFICIAL_HOST -notcontains $Next.Host) { throw "OFFICIAL_HOST blocked redirect: $Next" }
      $Uri = $Next
      continue
    }
    $Response.EnsureSuccessStatusCode()
    return @{ finalUrl = $Uri.AbsoluteUri; body = $Response.Content.ReadAsStringAsync().GetAwaiter().GetResult() }
  }
  throw 'Too many redirects'
}
$SourceUrls = @(
  'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/ilc_di11?lang=en',
  'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/ilc_di11?geo=IT&lang=en',
  'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/ilc_di11?geo=EU27_2020&lang=en',
  'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/ilc_di01?geo=IT&lang=en',
  'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/ilc_li01?freq=A&statinfo=MED_EI&hhcomp=A1&rskpovth=B_60&unit=EUR&geo=IT&lang=en',
  'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/ilc_li02?freq=A&statinfo=MED_EI&unit=PC&rskpovth=B_60&sex=T&age=TOTAL&geo=IT&lang=en',
  'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/ilc_li02?freq=A&statinfo=MED_EI&unit=PC&rskpovth=B_60&sex=T&age=TOTAL&geo=EU27_2020&lang=en',
  'https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?export=3&media=no&page=3&personalizza=no&tree=2025AAPFTOT020602'
)
foreach ($SourceUrl in $SourceUrls) {
  $Downloaded = Get-Official $SourceUrl
  Write-Output "$($Downloaded.finalUrl) $($Downloaded.body.Length) chars"
}